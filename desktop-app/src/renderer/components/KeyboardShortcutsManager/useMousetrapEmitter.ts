import {useEffect} from 'react';
import Mousetrap from 'mousetrap';
import {matchMouseNavigationButton} from 'common/shortcuts';
import PubSub from 'renderer/lib/pubsub';
import {SHORTCUT_CHANNEL, ShortcutChannel} from './constants';

export const keyboardShortcutsPubsub = new PubSub();

type NavigationSource = 'mouse' | 'ipc' | 'keyboard';

// Clicking a mouse side button on Windows/Linux can produce both a DOM mouseup
// (button 3/4) and a BrowserWindow `app-command` for the same physical click.
// Deduplicate cross-source triggers arriving within this window so each click
// moves history by strictly one step.
const CROSS_SOURCE_DEDUP_MS = 100;
let lastNavigation: {channel: ShortcutChannel; source: NavigationSource; at: number} | null = null;

export const resetNavigationDedupForTests = () => {
  lastNavigation = null;
};

export const publishForwardedShortcut = (channel: ShortcutChannel, source: NavigationSource) => {
  if (channel === SHORTCUT_CHANNEL.BACK || channel === SHORTCUT_CHANNEL.FORWARD) {
    const now = Date.now();
    if (
      lastNavigation !== null &&
      lastNavigation.channel === channel &&
      lastNavigation.source !== source &&
      now - lastNavigation.at < CROSS_SOURCE_DEDUP_MS
    ) {
      return;
    }
    lastNavigation = {channel, source, at: now};
  }
  keyboardShortcutsPubsub.publish(channel).catch((err) => {
    console.error('Forwarded shortcut failed', err);
  });
};

export const triggerMouseNavigation = (button: number): boolean => {
  const channel = matchMouseNavigationButton(button);
  if (channel === null) {
    return false;
  }
  publishForwardedShortcut(channel, 'mouse');
  return true;
};

// Mousetrap refuses to fire any shortcut while an <input>/<textarea> has
// focus, which silently disabled every app shortcut whenever the address bar
// was focused (zoom, reload, inspect...). Modifier combos never conflict with
// text entry — every shortcut we bind is a `mod+` combo — so let those
// through and keep the default guard for bare keys.
const defaultStopCallback = Mousetrap.prototype.stopCallback;
Mousetrap.prototype.stopCallback = function stopCallback(
  e: Mousetrap.ExtendedKeyboardEvent,
  element: Element,
  combo: string
): boolean {
  if (e.metaKey || e.ctrlKey) {
    return false;
  }
  return defaultStopCallback.call(this, e, element, combo);
};

const useMousetrapEmitter = (
  accelerator: string | string[],
  eventChannel: ShortcutChannel,
  action?: string | undefined
) => {
  useEffect(() => {
    const callback = (_e: Mousetrap.ExtendedKeyboardEvent, _combo: string) => {
      keyboardShortcutsPubsub.publish(eventChannel).catch((err) => {
        console.error('useMousetrapEmitter: callback: error: ', err);
      });
    };
    Mousetrap.bind(accelerator, callback, action);

    return () => {
      Mousetrap.unbind(accelerator, action);
    };
  }, [accelerator, eventChannel, action]);

  return null;
};

export default useMousetrapEmitter;
