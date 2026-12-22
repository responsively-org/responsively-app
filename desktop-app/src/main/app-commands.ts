import type {BrowserWindow} from 'electron';
import {matchAppCommand, ShortcutChannel} from '../common/shortcuts';

/**
 * Forwards OS-level browser navigation commands (Windows/Linux mouse Back and
 * Forward buttons) from a BrowserWindow into the app's shortcut channel.
 */
export const wireAppCommands = (
  win: Pick<BrowserWindow, 'on'>,
  onShortcut: (channel: ShortcutChannel) => void
) => {
  win.on('app-command', (_event, command) => {
    const channel = matchAppCommand(command);
    if (channel !== null) {
      onShortcut(channel);
    }
  });
};
