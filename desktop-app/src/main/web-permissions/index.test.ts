import {session} from 'electron';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import {IPC_MAIN_CHANNELS} from '../../common/constants';
import {WebPermissionHandlers} from '.';

vi.mock('electron', () => ({
  ipcMain: {handle: vi.fn(), listeners: vi.fn(() => [])},
  session: {
    defaultSession: {
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn(),
      webRequest: {onBeforeSendHeaders: vi.fn()},
    },
  },
}));

vi.mock('../../store', () => ({
  default: {
    get: vi.fn(() => [
      {
        origin: 'https://page.example',
        permissions: [{type: 'notifications', status: 'GRANTED'}],
      },
    ]),
    set: vi.fn(),
  },
}));

describe('permission requests', () => {
  const send = vi.fn();
  const webContents = {getURL: () => 'https://page.example/'} as Electron.WebContents;

  const request = (requestingUrl: string, isMainFrame: boolean) => {
    const callback = vi.fn();
    const handler = vi.mocked(session.defaultSession.setPermissionRequestHandler).mock.lastCall![0];
    handler!(webContents, 'notifications', callback, {requestingUrl, isMainFrame});
    return callback;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    WebPermissionHandlers(() => ({webContents: {send}}) as any).init();
  });

  it('applies a stored grant to the page it was given to', () => {
    expect(request('https://page.example/', true)).toHaveBeenCalledWith(true);
    expect(send).not.toHaveBeenCalled();
  });

  it('prompts for a cross-origin iframe instead of reusing the grant of its page', () => {
    expect(request('https://iframe.example/widget', false)).not.toHaveBeenCalled();
    expect(send).toHaveBeenCalledWith(IPC_MAIN_CHANNELS.PERMISSION_REQUEST, {
      permission: 'notifications',
      requestingOrigin: 'https://iframe.example',
    });
  });

  it('denies a frame without a usable origin and does not prompt', () => {
    expect(request('about:srcdoc', false)).toHaveBeenCalledWith(false);
    expect(send).not.toHaveBeenCalled();
  });
});
