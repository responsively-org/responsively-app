import {BrowserWindow, session, ipcMain} from 'electron';
import PermissionsManager, {PERMISSION_STATE} from './PermissionsManager';
import {IPC_MAIN_CHANNELS} from '../../common/constants';
import store from '../../store';
import {getRequestingOrigin} from './requesting-origin';

// Wired once per process; the getter keeps permission prompts working across
// macOS window close/recreate.
export const WebPermissionHandlers = (getMainWindow: () => BrowserWindow | null) => {
  const permissionsManager = new PermissionsManager(getMainWindow);
  return {
    init: () => {
      session.defaultSession.setPermissionRequestHandler(
        (_webContents, permission, callback, details) => {
          const origin = getRequestingOrigin(details);
          if (origin === null) {
            callback(false);
            return;
          }
          permissionsManager.requestPermission(origin, permission, callback);
        }
      );

      session.defaultSession.setPermissionCheckHandler(
        (_webContents, permission, requestingOrigin) => {
          const status = permissionsManager.getPermissionState(requestingOrigin, permission);
          return status === PERMISSION_STATE.GRANTED;
        }
      );

      session.defaultSession.webRequest.onBeforeSendHeaders(
        {
          urls: ['<all_urls>'],
        },
        (details, callback) => {
          const acceptLanguage = store.get('userPreferences.webRequestHeaderAcceptLanguage');
          if (acceptLanguage != null && acceptLanguage !== '') {
            details.requestHeaders['Accept-Language'] = store.get(
              'userPreferences.webRequestHeaderAcceptLanguage'
            );
          }
          callback({requestHeaders: details.requestHeaders});
        }
      );

      // Add IPC handlers for site permissions management
      ipcMain.handle(IPC_MAIN_CHANNELS.GET_SITE_PERMISSIONS, (_event, origin: string) => {
        return permissionsManager.getSitePermissions(origin);
      });

      ipcMain.handle(
        IPC_MAIN_CHANNELS.UPDATE_SITE_PERMISSION,
        (_event, {origin, type, state}: {origin: string; type: string; state: string}) => {
          permissionsManager.updateSitePermission(
            origin,
            type,
            state as (typeof PERMISSION_STATE)[keyof typeof PERMISSION_STATE]
          );
          return true;
        }
      );

      ipcMain.handle(IPC_MAIN_CHANNELS.CLEAR_SITE_PERMISSIONS, (_event, origin: string) => {
        permissionsManager.clearSitePermissions(origin);
        return true;
      });
    },
  };
};
