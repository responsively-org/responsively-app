import {EventEmitter} from 'events';
import type {BrowserWindow} from 'electron';
import {describe, expect, it, vi} from 'vitest';
import {SHORTCUT_CHANNEL} from '../common/shortcuts';
import {wireAppCommands} from './app-commands';

describe('wireAppCommands', () => {
  it('forwards browser-backward and browser-forward app commands to onShortcut', () => {
    const win = new EventEmitter();
    const onShortcut = vi.fn();

    wireAppCommands(win as unknown as BrowserWindow, onShortcut);

    win.emit('app-command', {}, 'browser-backward');
    win.emit('app-command', {}, 'browser-forward');

    expect(onShortcut.mock.calls).toEqual([[SHORTCUT_CHANNEL.BACK], [SHORTCUT_CHANNEL.FORWARD]]);
  });

  it('ignores unrelated app commands', () => {
    const win = new EventEmitter();
    const onShortcut = vi.fn();

    wireAppCommands(win as unknown as BrowserWindow, onShortcut);

    win.emit('app-command', {}, 'media-play-pause');
    win.emit('app-command', {}, 'volume-up');

    expect(onShortcut).not.toHaveBeenCalled();
  });
});
