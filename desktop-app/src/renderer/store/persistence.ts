import {createListenerMiddleware, isAnyOf} from '@reduxjs/toolkit';
import {PREVIEW_LAYOUTS} from 'common/constants';
import type {RootState} from '.';
import {addBookmark, removeBookmark} from './features/bookmarks';
import {
  removeDesignOverlay,
  setDesignOverlay,
  setOverlayImage,
  setOverlayMode,
  setOverlayOpacity,
  toggleDesignOverlay,
} from './features/design-overlay';
import {
  addSuite,
  addSuites,
  deleteAllSuites,
  deleteSuite,
  setDevices,
  setSuiteDevices,
  setCanvasPosition,
  resetCanvasPositions,
} from './features/device-manager';
import {setDockPosition} from './features/devtools';
import {
  localHtmlFile,
  setAddress,
  setAddressFromDevice,
  setCaptureMode,
  setLayout,
  toggleCanvasOption,
  updateFileWatcher,
  zoomIn,
  zoomOut,
  zoomSteps,
} from './features/renderer';
import {hideSupportForever, setDarkMode, setSupportShownAt, setWhatsNewSeen} from './features/ui';

/**
 * All electron-store persistence lives here as action listeners, keeping
 * reducers pure. Every write is key-scoped — writing one preference can never
 * clobber a sibling key (the historical cause of "theme resets when another
 * setting changes" bugs).
 */
export const persistenceMiddleware = createListenerMiddleware<RootState>();

const startListening = persistenceMiddleware.startListening;

startListening({
  actionCreator: setDarkMode,
  effect: (action) => {
    window.electron.store.set('ui.darkMode', action.payload);
  },
});

startListening({
  matcher: isAnyOf(setWhatsNewSeen, setSupportShownAt, hideSupportForever),
  effect: (_action, api) => {
    window.electron.store.set('ui.announcements', api.getState().ui.announcements);
  },
});

startListening({
  actionCreator: setDockPosition,
  effect: (action) => {
    window.electron.store.set('devtools.dockPosition', action.payload);
  },
});

startListening({
  matcher: isAnyOf(addBookmark, removeBookmark),
  effect: (_action, api) => {
    window.electron.store.set('bookmarks', api.getState().bookmarks.bookmarks);
  },
});

startListening({
  matcher: isAnyOf(
    setDesignOverlay,
    removeDesignOverlay,
    toggleDesignOverlay,
    setOverlayMode,
    setOverlayImage,
    setOverlayOpacity
  ),
  effect: (_action, api) => {
    window.electron.store.set('userPreferences.designOverlays', api.getState().designOverlay);
  },
});

startListening({
  actionCreator: setLayout,
  effect: (action) => {
    window.electron.store.set('ui.previewLayout', action.payload);
  },
});

startListening({
  actionCreator: setCaptureMode,
  effect: (action) => {
    window.electron.store.set('renderer.captureMode', action.payload);
  },
});

startListening({
  actionCreator: toggleCanvasOption,
  effect: (_action, api) => {
    window.electron.store.set('renderer.canvasOptions', api.getState().renderer.canvasOptions);
  },
});

startListening({
  matcher: isAnyOf(zoomIn, zoomOut),
  effect: (_action, api) => {
    const state = api.getState().renderer;
    const previous = api.getOriginalState().renderer;
    if (state.layout === PREVIEW_LAYOUTS.INDIVIDUAL) {
      if (state.individualZoomFactor !== previous.individualZoomFactor) {
        window.electron.store.set(
          'renderer.individualZoomStepIndex',
          zoomSteps.indexOf(state.individualZoomFactor)
        );
      }
    } else if (state.zoomFactor !== previous.zoomFactor) {
      window.electron.store.set('renderer.zoomStepIndex', zoomSteps.indexOf(state.zoomFactor));
    }
  },
});

startListening({
  matcher: isAnyOf(setAddress, setAddressFromDevice),
  effect: (_action, api) => {
    // Start/stop the local file watcher only on real address changes; moving
    // to another fragment of the watched page keeps the running watcher.
    const {address: previous} = api.getOriginalState().renderer;
    const {address} = api.getState().renderer;
    const file = localHtmlFile(address);
    if (address !== previous && (file === null || file !== localHtmlFile(previous))) {
      updateFileWatcher(address);
    }
  },
});

startListening({
  actionCreator: setDevices,
  effect: (action) => {
    window.electron.store.set(
      'deviceManager.activeDevices',
      action.payload.map((device) => device.id)
    );
  },
});

startListening({
  matcher: isAnyOf(
    setSuiteDevices,
    addSuite,
    addSuites,
    deleteSuite,
    deleteAllSuites,
    setCanvasPosition,
    resetCanvasPositions
  ),
  effect: (_action, api) => {
    window.electron.store.set('deviceManager.previewSuites', api.getState().deviceManager.suites);
  },
});
