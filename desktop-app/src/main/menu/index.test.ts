import {pathToFileURL} from 'node:url';
import {beforeEach, describe, expect, it, vi} from 'vitest';
import type {BrowserWindow, MenuItemConstructorOptions} from 'electron';
import {IPC_MAIN_CHANNELS} from '../../common/constants';

const {showOpenDialog, ipcHandle, ipcRemoveHandler, shellOpenExternal} = vi.hoisted(() => ({
  showOpenDialog: vi.fn(),
  ipcHandle: vi.fn(),
  ipcRemoveHandler: vi.fn(),
  shellOpenExternal: vi.fn(),
}));

vi.mock('electron', () => ({
  app: {quit: vi.fn()},
  dialog: {showOpenDialog},
  ipcMain: {handle: ipcHandle, removeHandler: ipcRemoveHandler},
  shell: {openExternal: shellOpenExternal},
  Menu: {buildFromTemplate: vi.fn()},
  BrowserWindow: class {},
}));

vi.mock('../util', () => ({getEnvironmentInfo: () => ({})}));
vi.mock('../app-updater', () => ({AppUpdater: class {}}));

import MenuBuilder from './index';

const makeWindow = () => {
  const send = vi.fn();
  const window = {
    webContents: {send},
    close: vi.fn(),
    setFullScreen: vi.fn(),
    isFullScreen: () => false,
  };
  return {window: window as unknown as BrowserWindow, send};
};

const getOpenItem = (builder: MenuBuilder): MenuItemConstructorOptions => {
  const fileMenu = builder.buildDefaultTemplate().find((item) => item.label === '&File');
  const submenu = (fileMenu?.submenu ?? []) as MenuItemConstructorOptions[];
  const openItem = submenu.find((item) => item.label === '&Open');
  if (openItem === undefined) {
    throw new Error('Open menu item missing');
  }
  return openItem;
};

const clickOpenItem = async (item: MenuItemConstructorOptions) => {
  await (item.click as () => Promise<void>)();
};

describe('MenuBuilder File > Open', () => {
  beforeEach(() => {
    showOpenDialog.mockReset();
    ipcHandle.mockReset();
    ipcRemoveHandler.mockReset();
  });

  it('opens the selected file in the previews', async () => {
    const {window, send} = makeWindow();
    const builder = new MenuBuilder(window, {} as never);
    const filePath = '/tmp/site/index.html';
    showOpenDialog.mockResolvedValue({canceled: false, filePaths: [filePath]});

    await clickOpenItem(getOpenItem(builder));

    expect(showOpenDialog).toHaveBeenCalledWith(window, {
      properties: ['openFile'],
      filters: [
        {name: 'HTML Files', extensions: ['html', 'htm']},
        {name: 'All Files', extensions: ['*']},
      ],
    });
    expect(send).toHaveBeenCalledWith(IPC_MAIN_CHANNELS.OPEN_URL, {
      url: pathToFileURL(filePath).toString(),
    });
  });

  it('does nothing when the dialog is cancelled', async () => {
    const {window, send} = makeWindow();
    const builder = new MenuBuilder(window, {} as never);
    showOpenDialog.mockResolvedValue({canceled: true, filePaths: []});

    await clickOpenItem(getOpenItem(builder));

    expect(send).not.toHaveBeenCalled();
  });
});
