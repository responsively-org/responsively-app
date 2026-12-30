import {beforeEach, describe, expect, it, vi} from 'vitest';
import type {Mock} from 'vitest';
import {CAPTURE_MODES, IPC_MAIN_CHANNELS, PREVIEW_LAYOUTS} from 'common/constants';
import {createAppStore} from './index';
import {addBookmark, removeBookmark} from './features/bookmarks';
import {setDesignOverlay} from './features/design-overlay';
import {
  addSuite,
  deleteSuite,
  setSuiteDevices,
  setViewportOptions,
  DEFAULT_SUITE,
} from './features/device-manager';
import {setDockPosition} from './features/devtools';
import {
  setAddress,
  setCaptureMode,
  setLayout,
  toggleCanvasOption,
  zoomIn,
  zoomOut,
} from './features/renderer';
import {setDarkMode} from './features/ui';

const setMock = () => window.electron.store.set as Mock;
const sendMessageMock = () => window.electron.ipcRenderer.sendMessage as Mock;

describe('persistence middleware', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('persists dark mode under its own key', () => {
    const store = createAppStore();
    store.dispatch(setDarkMode(false));
    expect(setMock()).toHaveBeenCalledWith('ui.darkMode', false);
    expect(setMock()).toHaveBeenCalledTimes(1);
  });

  it('persists dock position under its own key', () => {
    const store = createAppStore();
    store.dispatch(setDockPosition('RIGHT'));
    expect(setMock()).toHaveBeenCalledWith('devtools.dockPosition', 'RIGHT');
  });

  it('keeps viewport options in the current session without persisting them', () => {
    const store = createAppStore();
    store.dispatch(setViewportOptions({id: '10008', width: 640, colorScheme: 'dark'}));
    expect(store.getState().deviceManager.viewportOverrides['10008']).toEqual({
      width: 640,
      colorScheme: 'dark',
    });
    expect(setMock()).not.toHaveBeenCalled();
    expect(createAppStore().getState().deviceManager.viewportOverrides).toEqual({});
  });

  it('persists bookmarks on add and remove', () => {
    const store = createAppStore();
    store.dispatch(addBookmark({name: 'Docs', address: 'https://docs.com'}));
    const [bookmark] = store.getState().bookmarks.bookmarks;
    expect(setMock()).toHaveBeenCalledWith('bookmarks', [bookmark]);
    store.dispatch(removeBookmark({id: bookmark.id}));
    expect(setMock()).toHaveBeenLastCalledWith('bookmarks', []);
  });

  it('persists design overlays as a whole map', () => {
    const store = createAppStore();
    const overlayState = {image: 'x', opacity: 0.5, position: 'overlay' as const, enabled: true};
    store.dispatch(setDesignOverlay({resolution: '390x844', overlayState}));
    expect(setMock()).toHaveBeenCalledWith('userPreferences.designOverlays', {
      '390x844': overlayState,
    });
  });

  it('persists layout and zoom step under their own keys', () => {
    const store = createAppStore();
    store.dispatch(setLayout(PREVIEW_LAYOUTS.COLUMN));
    expect(setMock()).toHaveBeenCalledWith('ui.previewLayout', PREVIEW_LAYOUTS.COLUMN);
    store.dispatch(zoomIn());
    expect(setMock()).toHaveBeenCalledWith('renderer.zoomStepIndex', 9);
  });

  it('persists the last picked capture under its own key', () => {
    const store = createAppStore();
    store.dispatch(setCaptureMode(CAPTURE_MODES.VISIBLE));
    expect(store.getState().renderer.captureMode).toBe(CAPTURE_MODES.VISIBLE);
    expect(setMock()).toHaveBeenCalledExactlyOnceWith(
      'renderer.captureMode',
      CAPTURE_MODES.VISIBLE
    );
  });

  it('persists the canvas view options as one object', () => {
    const store = createAppStore();
    store.dispatch(toggleCanvasOption('showBezels'));
    expect(setMock()).toHaveBeenCalledWith('renderer.canvasOptions', {
      showBezels: false,
      showNames: true,
      showDims: true,
    });
    store.dispatch(toggleCanvasOption('showNames'));
    expect(setMock()).toHaveBeenLastCalledWith('renderer.canvasOptions', {
      showBezels: false,
      showNames: false,
      showDims: true,
    });
  });

  it('does not write zoom when already at the boundary', () => {
    const store = createAppStore();
    for (let i = 0; i < 20; i += 1) {
      store.dispatch(zoomOut());
    }
    setMock().mockClear();
    store.dispatch(zoomOut());
    expect(setMock()).not.toHaveBeenCalled();
  });

  it('drives the file watcher from address changes only', () => {
    const store = createAppStore();
    store.dispatch(setAddress('file:///Users/dev/page.html'));
    expect(sendMessageMock()).toHaveBeenCalledWith(IPC_MAIN_CHANNELS.START_WATCHING_FILE, {
      path: 'file:///Users/dev/page.html',
    });
    sendMessageMock().mockClear();
    store.dispatch(setAddress('file:///Users/dev/page.html'));
    expect(sendMessageMock()).not.toHaveBeenCalled();
    store.dispatch(setAddress('https://example.com/'));
    expect(sendMessageMock()).toHaveBeenCalledWith(IPC_MAIN_CHANNELS.STOP_WATCHER);
  });

  it.each([
    'file:///Users/dev/page.html#about',
    'file:///Users/dev/page.htm?theme=dark',
    'file:///Users/dev/My%20Site/page.HTML',
  ])('watches the local page behind %s', (address) => {
    const store = createAppStore();
    store.dispatch(setAddress(address));
    expect(sendMessageMock()).toHaveBeenCalledWith(IPC_MAIN_CHANNELS.START_WATCHING_FILE, {
      path: address,
    });
  });

  it('keeps the running file watcher while moving within the same local page', () => {
    const store = createAppStore();
    store.dispatch(setAddress('file:///Users/dev/page.html'));
    sendMessageMock().mockClear();
    store.dispatch(setAddress('file:///Users/dev/page.html#about'));
    expect(sendMessageMock()).not.toHaveBeenCalled();
    store.dispatch(setAddress('file:///Users/dev/other.html'));
    expect(sendMessageMock()).toHaveBeenCalledWith(IPC_MAIN_CHANNELS.START_WATCHING_FILE, {
      path: 'file:///Users/dev/other.html',
    });
  });

  it.each(['https://example.com/page.html', 'file:///Users/dev/notes.txt#page.html', 'page.html'])(
    'does not watch %s',
    (address) => {
      const store = createAppStore();
      store.dispatch(setAddress(address));
      expect(sendMessageMock()).toHaveBeenCalledTimes(1);
      expect(sendMessageMock()).toHaveBeenCalledWith(IPC_MAIN_CHANNELS.STOP_WATCHER);
    }
  );

  it('watches a local page the app starts with', async () => {
    const homepage = 'file:///Users/dev/page.html';
    const getMock = window.electron.store.get as Mock;
    getMock.mockImplementation((key: string) => (key === 'homepage' ? homepage : undefined));
    vi.resetModules();
    await import('./index');
    getMock.mockReset();
    expect(sendMessageMock()).toHaveBeenCalledWith(IPC_MAIN_CHANNELS.START_WATCHING_FILE, {
      path: homepage,
    });
  });

  it('persists suites on every suite mutation', () => {
    const store = createAppStore();
    store.dispatch(setSuiteDevices({suite: 'default', devices: ['10008']}));
    expect(setMock()).toHaveBeenCalledWith('deviceManager.previewSuites', [
      {...DEFAULT_SUITE, devices: ['10008']},
    ]);
    store.dispatch(addSuite({id: 's2', name: 'Mobile', devices: ['10013']}));
    store.dispatch(deleteSuite('s2'));
    expect(setMock()).toHaveBeenLastCalledWith('deviceManager.previewSuites', [
      {...DEFAULT_SUITE, devices: ['10008']},
    ]);
  });
});
