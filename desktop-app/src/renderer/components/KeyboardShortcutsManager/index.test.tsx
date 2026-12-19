import {cleanup, render} from '@testing-library/react';
import {IPC_MAIN_CHANNELS} from 'common/constants';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {SHORTCUT_CHANNEL, ShortcutChannel} from './constants';
import KeyboardShortcutsManager from './index';
import {
  keyboardShortcutsPubsub,
  resetNavigationDedupForTests,
  triggerMouseNavigation,
} from './useMousetrapEmitter';

describe('KeyboardShortcutsManager mouse and hardware navigation', () => {
  let ipcShortcutHandler: ((channel: ShortcutChannel) => void) | undefined;

  beforeEach(() => {
    vi.clearAllMocks();
    resetNavigationDedupForTests();
    ipcShortcutHandler = undefined;
    vi.mocked(window.electron.ipcRenderer.on).mockImplementation(((
      channel: string,
      handler: (arg: ShortcutChannel) => void
    ) => {
      if (channel === IPC_MAIN_CHANNELS.SHORTCUT_TRIGGERED) {
        ipcShortcutHandler = handler;
      }
      return vi.fn();
    }) as typeof window.electron.ipcRenderer.on);
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('publishes BACK and FORWARD on mouseup for buttons 3 and 4 and ignores normal clicks', () => {
    const back = vi.fn();
    const forward = vi.fn();
    keyboardShortcutsPubsub.subscribe(SHORTCUT_CHANNEL.BACK, back);
    keyboardShortcutsPubsub.subscribe(SHORTCUT_CHANNEL.FORWARD, forward);

    render(<KeyboardShortcutsManager />);

    const normalClick = new MouseEvent('mouseup', {button: 0, cancelable: true});
    window.dispatchEvent(normalClick);
    expect(normalClick.defaultPrevented).toBe(false);
    expect(back).not.toHaveBeenCalled();

    const backClick = new MouseEvent('mouseup', {button: 3, cancelable: true});
    window.dispatchEvent(backClick);
    expect(backClick.defaultPrevented).toBe(true);
    expect(back).toHaveBeenCalledOnce();

    const forwardClick = new MouseEvent('mouseup', {button: 4, cancelable: true});
    window.dispatchEvent(forwardClick);
    expect(forwardClick.defaultPrevented).toBe(true);
    expect(forward).toHaveBeenCalledOnce();

    keyboardShortcutsPubsub.unsubscribe(SHORTCUT_CHANNEL.BACK, back);
    keyboardShortcutsPubsub.unsubscribe(SHORTCUT_CHANNEL.FORWARD, forward);
  });

  it('deduplicates a mouseup and a matching main-process app-command arriving together', () => {
    vi.useFakeTimers();
    const back = vi.fn();
    keyboardShortcutsPubsub.subscribe(SHORTCUT_CHANNEL.BACK, back);

    render(<KeyboardShortcutsManager />);
    expect(ipcShortcutHandler).toBeDefined();

    // mouseup first, then app-command 5ms later -> fires once
    triggerMouseNavigation(3);
    vi.advanceTimersByTime(5);
    ipcShortcutHandler?.(SHORTCUT_CHANNEL.BACK);
    expect(back).toHaveBeenCalledTimes(1);

    // After the dedup window, app-command first then mouseup 5ms later -> fires once more
    vi.advanceTimersByTime(200);
    ipcShortcutHandler?.(SHORTCUT_CHANNEL.BACK);
    vi.advanceTimersByTime(5);
    triggerMouseNavigation(3);
    expect(back).toHaveBeenCalledTimes(2);

    keyboardShortcutsPubsub.unsubscribe(SHORTCUT_CHANNEL.BACK, back);
  });

  it('publishes BACK and FORWARD for hardware BrowserBack and BrowserForward keys', () => {
    const back = vi.fn();
    const forward = vi.fn();
    keyboardShortcutsPubsub.subscribe(SHORTCUT_CHANNEL.BACK, back);
    keyboardShortcutsPubsub.subscribe(SHORTCUT_CHANNEL.FORWARD, forward);

    render(<KeyboardShortcutsManager />);

    const backKey = new KeyboardEvent('keydown', {code: 'BrowserBack', cancelable: true});
    window.dispatchEvent(backKey);
    expect(backKey.defaultPrevented).toBe(true);
    expect(back).toHaveBeenCalledOnce();

    const forwardKey = new KeyboardEvent('keydown', {code: 'BrowserForward', cancelable: true});
    window.dispatchEvent(forwardKey);
    expect(forwardKey.defaultPrevented).toBe(true);
    expect(forward).toHaveBeenCalledOnce();

    keyboardShortcutsPubsub.unsubscribe(SHORTCUT_CHANNEL.BACK, back);
    keyboardShortcutsPubsub.unsubscribe(SHORTCUT_CHANNEL.FORWARD, forward);
  });
});
