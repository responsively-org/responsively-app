/* eslint-disable @typescript-eslint/no-explicit-any -- CDP payloads are untyped by Electron */
import {BrowserWindow, ipcMain, webContents, WebContentsView} from 'electron';
import {DOCK_POSITION, IPC_MAIN_CHANNELS} from '../../common/constants';
import {DockPosition} from '../../renderer/store/features/devtools';
import {acquireDebugger} from '../debugger-lease';
import log from '../logging';
import {isRegisteredWebview} from '../webview-registry';

let devtoolsView: WebContentsView | undefined;
// A WebContentsView is a native child view: it always paints above the page,
// so any DOM modal or popover overlapping it is occluded (#694/#651). The
// renderer reports when an overlay is open and we detach the view meanwhile.
let devtoolsBounds: Electron.Rectangle | undefined;
let overlayOpen = false;
let devtoolsWebview: Electron.WebContents | undefined;
let mainWindow: BrowserWindow | undefined;
const inspectorSessions = new WeakMap<Electron.Debugger, () => void>();

export interface OpenDevtoolsArgs {
  webviewId: number;
  dockPosition: DockPosition;
  bounds?: Electron.Rectangle;
}

export interface ResizeDevtoolsArgs {
  bounds: Electron.Rectangle;
}

export interface OpenDevtoolsResult {
  status: boolean;
}

export interface ToggleInspectorArgs {
  webviewId: number;
}

export interface ToggleInspectorResult {
  status: boolean;
}

export interface InspectElementArgs {
  coords: {x: number; y: number};
  webviewId: number;
}

const onInspectNodeRequested = async (
  backendNodeId: number,
  dbg: Electron.Debugger,
  webviewId: number
) => {
  const [
    {
      model: {
        content: [x, y],
      },
    },
  ] = await Promise.all([
    dbg.sendCommand('DOM.getBoxModel', {
      backendNodeId,
    }),
    dbg.sendCommand('Overlay.setInspectMode', {
      mode: 'none',
      highlightConfig: {},
    }),
  ]);

  const args: InspectElementArgs = {
    coords: {x, y},
    webviewId,
  };
  mainWindow?.webContents.send(IPC_MAIN_CHANNELS.INSPECT_ELEMENT, args);
};

const onDebuggerEvent = async (
  _: any,
  method: string,
  params: any,
  dbg: Electron.Debugger,
  webviewId: number
) => {
  switch (method) {
    case 'Overlay.inspectNodeRequested':
      await onInspectNodeRequested(params.backendNodeId, dbg, webviewId);
      break;
    default:
      break;
  }
};

const enableInspector = async (
  _: any,
  args: ToggleInspectorArgs
): Promise<ToggleInspectorResult> => {
  const {webviewId} = args;
  if (!isRegisteredWebview(webviewId)) {
    return {status: false};
  }
  const webViewContents = webContents.fromId(webviewId);
  if (webViewContents === undefined) {
    return {status: false};
  }

  const dbg = webViewContents.debugger;
  if (!inspectorSessions.has(dbg)) {
    const releaseDebugger = acquireDebugger(webViewContents);
    const onMessage = (__: any, method: string, params: any) => {
      onDebuggerEvent(__, method, params, dbg, webviewId);
    };
    const releaseInspector = () => {
      inspectorSessions.delete(dbg);
      dbg.removeListener('message', onMessage);
      dbg.removeListener('detach', releaseInspector);
      releaseDebugger();
    };
    inspectorSessions.set(dbg, releaseInspector);
    dbg.on('message', onMessage);
    dbg.once('detach', releaseInspector);
  }
  try {
    await dbg.sendCommand('DOM.enable');
    await dbg.sendCommand('Overlay.enable');
    await dbg.sendCommand('Overlay.setInspectMode', {
      mode: 'searchForNode',
      highlightConfig: {
        showInfo: true,
        showStyles: true,
        contentColor: {r: 111, g: 168, b: 220, a: 0.66},
        paddingColor: {r: 147, g: 196, b: 125, a: 0.66},
        borderColor: {r: 255, g: 229, b: 153, a: 0.66},
        marginColor: {r: 246, g: 178, b: 107, a: 0.66},
      },
    });
  } catch (error) {
    inspectorSessions.get(dbg)?.();
    throw error;
  }
  return {status: true};
};

const disableInspector = async (
  _: any,
  args: ToggleInspectorArgs
): Promise<ToggleInspectorResult> => {
  const {webviewId} = args;
  if (!isRegisteredWebview(webviewId)) {
    return {status: false};
  }
  const webViewContents = webContents.fromId(webviewId);
  if (webViewContents === undefined) {
    return {status: false};
  }
  const dbg = webViewContents.debugger;
  try {
    await dbg.sendCommand('Overlay.setInspectMode', {
      mode: 'none',
      highlightConfig: {},
    });
  } catch (err) {
    log.warn('Error detaching debugger', err);
  } finally {
    inspectorSessions.get(dbg)?.();
  }
  return {status: true};
};

/** Attaches or detaches the devtools view to match the current overlay state. */
const applyDevtoolsPlacement = () => {
  if (devtoolsView == null || mainWindow == null || mainWindow.isDestroyed()) {
    return;
  }
  try {
    const isAttached = mainWindow.contentView.children.includes(devtoolsView);
    if (overlayOpen) {
      if (isAttached) {
        mainWindow.contentView.removeChildView(devtoolsView);
      }
      return;
    }
    if (!isAttached) {
      mainWindow.contentView.addChildView(devtoolsView);
    }
    if (devtoolsBounds !== undefined) {
      devtoolsView.setBounds(devtoolsBounds);
    }
  } catch (err) {
    log.error('Error placing devtools', err);
  }
};

const teardownDevtools = ({preserveBounds = false} = {}) => {
  if (devtoolsWebview != null && !devtoolsWebview.isDestroyed()) {
    devtoolsWebview.closeDevTools();
  }
  devtoolsWebview = undefined;
  if (devtoolsView != null) {
    if (
      mainWindow != null &&
      !mainWindow.isDestroyed() &&
      mainWindow.contentView.children.includes(devtoolsView)
    ) {
      mainWindow.contentView.removeChildView(devtoolsView);
    }
    if (!devtoolsView.webContents.isDestroyed()) {
      devtoolsView.webContents.close();
    }
    devtoolsView = undefined;
  }
  if (!preserveBounds) {
    devtoolsBounds = undefined;
  }
};

const openDevtools = async (_: any, arg: OpenDevtoolsArgs): Promise<OpenDevtoolsResult> => {
  const {webviewId, dockPosition} = arg;
  if (!isRegisteredWebview(webviewId)) {
    return {status: false};
  }
  const optionalWebview = webContents.fromId(webviewId);
  if (mainWindow == null || optionalWebview === undefined) {
    return {status: false};
  }
  if (dockPosition === DOCK_POSITION.UNDOCKED) {
    if (devtoolsView != null) {
      teardownDevtools();
    }
    devtoolsWebview = optionalWebview;
    devtoolsWebview.openDevTools({mode: 'detach'});
    return {status: true};
  }
  // Tear down any previous docked view before creating a new one so the old
  // WebContentsView is never orphaned on screen. Preserve existing bounds so a
  // replacement opened while DevtoolsResizer is already mounted attaches in place.
  teardownDevtools({preserveBounds: true});
  if (optionalWebview.isDevToolsOpened()) {
    optionalWebview.closeDevTools();
  }
  devtoolsWebview = optionalWebview;
  const view = new WebContentsView();
  devtoolsView = view;
  devtoolsWebview.setDevToolsWebContents(view.webContents);
  devtoolsWebview.openDevTools();
  if (arg.bounds !== undefined) {
    devtoolsBounds = arg.bounds;
  }
  if (devtoolsBounds !== undefined) {
    applyDevtoolsPlacement();
  }

  view.webContents
    .executeJavaScript(
      `
      (async function () {
        const sleep = ms => (new Promise(resolve => setTimeout(resolve, ms)));
        var retryCount = 0;
        var done = false;
        while(retryCount < 10 && !done) {
          try {
            retryCount++;
            // Chromium >=150 hosts the main tabbed pane at '.main-tabbed-pane';
            // older versions wrapped it in 'div[slot="insertion-point-main"]'.
            const pane = document.querySelector('.main-tabbed-pane') || document.querySelector('div[slot="insertion-point-main"]');
            pane.shadowRoot.querySelector('devtools-toolbar.tabbed-pane-left-toolbar, .tabbed-pane-left-toolbar.toolbar').style.display = 'none'
            done = true
          } catch(err){
            await sleep(100);
          }
        }
      })()
    `
    )
    .catch((err) => {
      log.warn('Error removing the native inspect button', err);
    });

  return {status: true};
};

const resizeDevtools = async (_: any, arg: ResizeDevtoolsArgs) => {
  devtoolsBounds = arg.bounds;
  applyDevtoolsPlacement();
};

const setOverlayOpen = async (_: any, arg: {isOpen: boolean}) => {
  overlayOpen = arg.isOpen;
  applyDevtoolsPlacement();
};

const closeDevTools = async () => {
  teardownDevtools();
};

export const initDevtoolsHandlers = (_mainWindow: BrowserWindow | undefined) => {
  teardownDevtools();
  overlayOpen = false;
  mainWindow = _mainWindow;

  ipcMain.removeHandler(IPC_MAIN_CHANNELS.OPEN_DEVTOOLS);
  ipcMain.handle(IPC_MAIN_CHANNELS.OPEN_DEVTOOLS, openDevtools);

  ipcMain.removeHandler(IPC_MAIN_CHANNELS.RESIZE_DEVTOOLS);
  ipcMain.handle(IPC_MAIN_CHANNELS.RESIZE_DEVTOOLS, resizeDevtools);

  ipcMain.removeHandler(IPC_MAIN_CHANNELS.CLOSE_DEVTOOLS);
  ipcMain.handle(IPC_MAIN_CHANNELS.CLOSE_DEVTOOLS, closeDevTools);

  ipcMain.removeHandler(IPC_MAIN_CHANNELS.SET_OVERLAY_OPEN);
  ipcMain.handle(IPC_MAIN_CHANNELS.SET_OVERLAY_OPEN, setOverlayOpen);

  ipcMain.removeHandler(IPC_MAIN_CHANNELS.ENABLE_INSPECTOR_OVERLAY);
  ipcMain.handle(IPC_MAIN_CHANNELS.ENABLE_INSPECTOR_OVERLAY, enableInspector);

  ipcMain.removeHandler(IPC_MAIN_CHANNELS.DISABLE_INSPECTOR_OVERLAY);
  ipcMain.handle(IPC_MAIN_CHANNELS.DISABLE_INSPECTOR_OVERLAY, disableInspector);
};
