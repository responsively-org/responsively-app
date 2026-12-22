import type {BrowserWindow, WebContents} from 'electron';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {DOCK_POSITION, IPC_MAIN_CHANNELS} from '../../common/constants';

type IpcHandler = (_event: unknown, arg?: unknown) => Promise<unknown>;

interface MockWebContentsView {
  setBounds: ReturnType<typeof vi.fn>;
  webContents: {
    close: ReturnType<typeof vi.fn>;
    executeJavaScript: ReturnType<typeof vi.fn>;
    isDestroyed: ReturnType<typeof vi.fn>;
  };
}

const {handlers, createdViews, webContentsMap, registeredWebviews} = vi.hoisted(() => ({
  handlers: new Map<string, IpcHandler>(),
  createdViews: [] as MockWebContentsView[],
  webContentsMap: new Map<number, WebContents>(),
  registeredWebviews: new Set<number>(),
}));

vi.mock('electron', () => {
  class FakeWebContentsView implements MockWebContentsView {
    setBounds = vi.fn();

    webContents: MockWebContentsView['webContents'];

    constructor() {
      let destroyed = false;
      this.webContents = {
        close: vi.fn(() => {
          destroyed = true;
        }),
        executeJavaScript: vi.fn().mockResolvedValue(undefined),
        isDestroyed: vi.fn(() => destroyed),
      };
      createdViews.push(this);
    }
  }

  return {
    ipcMain: {
      handle: vi.fn((channel: string, handler: IpcHandler) => {
        handlers.set(channel, handler);
      }),
      removeHandler: vi.fn((channel: string) => {
        handlers.delete(channel);
      }),
    },
    webContents: {
      fromId: vi.fn((id: number) => webContentsMap.get(id)),
    },
    WebContentsView: FakeWebContentsView,
  };
});

vi.mock('../webview-registry', () => ({
  isRegisteredWebview: vi.fn((id: number) => registeredWebviews.has(id)),
}));

vi.mock('../logging', () => ({
  default: {warn: vi.fn(), error: vi.fn(), info: vi.fn()},
}));

import {initDevtoolsHandlers} from './index';

const createMockWebview = (id: number) => {
  let destroyed = false;
  let devToolsOpened = false;
  const mock = {
    setDevToolsWebContents: vi.fn(),
    openDevTools: vi.fn(() => {
      devToolsOpened = true;
    }),
    closeDevTools: vi.fn(() => {
      if (destroyed) {
        throw new TypeError('Object has been destroyed');
      }
      devToolsOpened = false;
    }),
    isDevToolsOpened: vi.fn(() => devToolsOpened),
    isDestroyed: vi.fn(() => destroyed),
    markDestroyed: () => {
      destroyed = true;
    },
  };
  webContentsMap.set(id, mock as unknown as WebContents);
  registeredWebviews.add(id);
  return mock;
};

const createMainWindow = () => {
  const children: MockWebContentsView[] = [];
  const contentView = {
    children,
    addChildView: vi.fn((view: MockWebContentsView) => {
      if (!children.includes(view)) {
        children.push(view);
      }
    }),
    removeChildView: vi.fn((view: MockWebContentsView) => {
      const idx = children.indexOf(view);
      if (idx !== -1) {
        children.splice(idx, 1);
      }
    }),
  };
  const win = {
    contentView,
    isDestroyed: vi.fn(() => false),
  };
  return {win: win as unknown as BrowserWindow, contentView};
};

const invoke = (channel: string, arg?: unknown) => {
  const handler = handlers.get(channel);
  if (handler === undefined) {
    throw new Error(`No handler registered for ${channel}`);
  }
  return handler({}, arg);
};

describe('devtools view lifecycle', () => {
  const bounds = {x: 0, y: 400, width: 1200, height: 470};

  beforeEach(() => {
    vi.clearAllMocks();
    handlers.clear();
    createdViews.length = 0;
    webContentsMap.clear();
    registeredWebviews.clear();
  });

  it('closes and removes the previous docked devtools view when opening devtools for another device', async () => {
    const {win, contentView} = createMainWindow();
    const first = createMockWebview(101);
    const second = createMockWebview(102);
    initDevtoolsHandlers(win);

    await invoke(IPC_MAIN_CHANNELS.OPEN_DEVTOOLS, {
      webviewId: 101,
      dockPosition: DOCK_POSITION.BOTTOM,
    });
    await invoke(IPC_MAIN_CHANNELS.RESIZE_DEVTOOLS, {bounds});
    expect(createdViews).toHaveLength(1);
    const firstView = createdViews[0];
    expect(contentView.children).toEqual([firstView]);

    await invoke(IPC_MAIN_CHANNELS.OPEN_DEVTOOLS, {
      webviewId: 102,
      dockPosition: DOCK_POSITION.BOTTOM,
    });
    expect(createdViews).toHaveLength(2);
    const secondView = createdViews[1];

    expect(first.closeDevTools).toHaveBeenCalledOnce();
    expect(firstView.webContents.close).toHaveBeenCalledOnce();
    expect(contentView.children).toEqual([secondView]);
    expect(secondView.setBounds).toHaveBeenCalledWith(bounds);

    await invoke(IPC_MAIN_CHANNELS.CLOSE_DEVTOOLS);
    expect(second.closeDevTools).toHaveBeenCalledOnce();
    expect(secondView.webContents.close).toHaveBeenCalledOnce();
    expect(contentView.children).toEqual([]);
  });

  it('closes and replaces the docked devtools view when reopened on the same device', async () => {
    const {win, contentView} = createMainWindow();
    const webview = createMockWebview(101);
    initDevtoolsHandlers(win);

    await invoke(IPC_MAIN_CHANNELS.OPEN_DEVTOOLS, {
      webviewId: 101,
      dockPosition: DOCK_POSITION.RIGHT,
    });
    await invoke(IPC_MAIN_CHANNELS.RESIZE_DEVTOOLS, {bounds});
    const firstView = createdViews[0];

    await invoke(IPC_MAIN_CHANNELS.OPEN_DEVTOOLS, {
      webviewId: 101,
      dockPosition: DOCK_POSITION.RIGHT,
    });
    const secondView = createdViews[1];

    expect(webview.closeDevTools).toHaveBeenCalledOnce();
    expect(firstView.webContents.close).toHaveBeenCalledOnce();
    expect(contentView.children).toEqual([secondView]);
    expect(secondView.setBounds).toHaveBeenCalledWith(bounds);
  });

  it('cleans up an existing docked view when opening undocked devtools', async () => {
    const {win, contentView} = createMainWindow();
    const first = createMockWebview(101);
    const second = createMockWebview(102);
    initDevtoolsHandlers(win);

    await invoke(IPC_MAIN_CHANNELS.OPEN_DEVTOOLS, {
      webviewId: 101,
      dockPosition: DOCK_POSITION.BOTTOM,
    });
    await invoke(IPC_MAIN_CHANNELS.RESIZE_DEVTOOLS, {bounds});
    const firstView = createdViews[0];

    await invoke(IPC_MAIN_CHANNELS.OPEN_DEVTOOLS, {
      webviewId: 102,
      dockPosition: DOCK_POSITION.UNDOCKED,
    });

    expect(first.closeDevTools).toHaveBeenCalledOnce();
    expect(firstView.webContents.close).toHaveBeenCalledOnce();
    expect(contentView.children).toEqual([]);
    expect(second.openDevTools).toHaveBeenCalledWith({mode: 'detach'});
  });

  it('still detaches and closes the previous view if its webview was already destroyed', async () => {
    const {win, contentView} = createMainWindow();
    const first = createMockWebview(101);
    createMockWebview(102);
    initDevtoolsHandlers(win);

    await invoke(IPC_MAIN_CHANNELS.OPEN_DEVTOOLS, {
      webviewId: 101,
      dockPosition: DOCK_POSITION.BOTTOM,
    });
    await invoke(IPC_MAIN_CHANNELS.RESIZE_DEVTOOLS, {bounds});
    const firstView = createdViews[0];
    first.markDestroyed();

    await invoke(IPC_MAIN_CHANNELS.OPEN_DEVTOOLS, {
      webviewId: 102,
      dockPosition: DOCK_POSITION.BOTTOM,
    });
    const secondView = createdViews[1];

    expect(first.closeDevTools).not.toHaveBeenCalled();
    expect(firstView.webContents.close).toHaveBeenCalledOnce();
    expect(contentView.children).toEqual([secondView]);
  });

  it('keeps the existing devtools view intact when an invalid webviewId is passed', async () => {
    const {win, contentView} = createMainWindow();
    createMockWebview(101);
    initDevtoolsHandlers(win);

    await invoke(IPC_MAIN_CHANNELS.OPEN_DEVTOOLS, {
      webviewId: 101,
      dockPosition: DOCK_POSITION.BOTTOM,
    });
    await invoke(IPC_MAIN_CHANNELS.RESIZE_DEVTOOLS, {bounds});
    const firstView = createdViews[0];

    const result = await invoke(IPC_MAIN_CHANNELS.OPEN_DEVTOOLS, {
      webviewId: 999,
      dockPosition: DOCK_POSITION.BOTTOM,
    });

    expect(result).toEqual({status: false});
    expect(firstView.webContents.close).not.toHaveBeenCalled();
    expect(contentView.children).toEqual([firstView]);
  });

  it('keeps the replacement view detached while an overlay is open and attaches it on close', async () => {
    const {win, contentView} = createMainWindow();
    createMockWebview(101);
    createMockWebview(102);
    initDevtoolsHandlers(win);

    await invoke(IPC_MAIN_CHANNELS.OPEN_DEVTOOLS, {
      webviewId: 101,
      dockPosition: DOCK_POSITION.BOTTOM,
    });
    await invoke(IPC_MAIN_CHANNELS.RESIZE_DEVTOOLS, {bounds});
    const firstView = createdViews[0];

    await invoke(IPC_MAIN_CHANNELS.SET_OVERLAY_OPEN, {isOpen: true});
    expect(contentView.children).toEqual([]);

    await invoke(IPC_MAIN_CHANNELS.OPEN_DEVTOOLS, {
      webviewId: 102,
      dockPosition: DOCK_POSITION.BOTTOM,
    });
    const secondView = createdViews[1];
    expect(firstView.webContents.close).toHaveBeenCalledOnce();
    expect(contentView.children).toEqual([]);

    await invoke(IPC_MAIN_CHANNELS.SET_OVERLAY_OPEN, {isOpen: false});
    expect(contentView.children).toEqual([secondView]);
    expect(secondView.setBounds).toHaveBeenCalledWith(bounds);
  });
});
