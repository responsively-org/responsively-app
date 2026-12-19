import {IPC_MAIN_CHANNELS} from 'common/constants';
import {useEffect} from 'react';
import {SHORTCUT_CHANNEL, SHORTCUT_KEYS, ShortcutChannel} from './constants';
import useMousetrapEmitter, {
  publishForwardedShortcut,
  triggerMouseNavigation,
} from './useMousetrapEmitter';

const KeyboardShortcutsManager = () => {
  for (const [channel, keys] of Object.entries(SHORTCUT_KEYS)) {
    // eslint-disable-next-line react-hooks/rules-of-hooks
    useMousetrapEmitter(keys, channel as ShortcutChannel);
  }

  // Shortcuts typed inside a preview webview and OS app-commands are matched
  // in the main process and forwarded here.
  useEffect(() => {
    const unsubscribe = window.electron.ipcRenderer.on<ShortcutChannel>(
      IPC_MAIN_CHANNELS.SHORTCUT_TRIGGERED,
      (channel) => {
        publishForwardedShortcut(channel, 'ipc');
      }
    );
    return unsubscribe;
  }, []);

  // Mouse side buttons (3 = Back, 4 = Forward) and hardware BrowserBack /
  // BrowserForward keys landing on the host window.
  useEffect(() => {
    const onMouseUp = (e: MouseEvent) => {
      if (triggerMouseNavigation(e.button)) {
        e.preventDefault();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) {
        return;
      }
      if (e.code === 'BrowserBack') {
        e.preventDefault();
        publishForwardedShortcut(SHORTCUT_CHANNEL.BACK, 'keyboard');
      } else if (e.code === 'BrowserForward') {
        e.preventDefault();
        publishForwardedShortcut(SHORTCUT_CHANNEL.FORWARD, 'keyboard');
      }
    };
    window.addEventListener('mouseup', onMouseUp, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('mouseup', onMouseUp, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, []);

  return null;
};

export default KeyboardShortcutsManager;
