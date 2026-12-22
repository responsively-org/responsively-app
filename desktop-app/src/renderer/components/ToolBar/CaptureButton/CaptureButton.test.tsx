import {fireEvent, render, screen, waitFor} from '@testing-library/react';
import {CAPTURE_MODES, CaptureMode} from 'common/constants';
import {describe, expect, it, vi} from 'vitest';
import {CaptureButton} from './index';

const setup = (mode: CaptureMode) => {
  const onCapture = vi.fn();
  const onSelect = vi.fn();
  render(
    <CaptureButton mode={mode} isCapturing={false} onCapture={onCapture} onSelect={onSelect} />
  );
  return {onCapture, onSelect};
};

const openOptions = () => fireEvent.click(screen.getByTitle('More capture options'));

describe('CaptureButton', () => {
  it('runs the current capture from the main button', () => {
    const {onCapture, onSelect} = setup(CAPTURE_MODES.FULL_PAGE);
    fireEvent.click(screen.getByTitle('Screenshot All WebViews'));
    expect(onCapture).toHaveBeenCalledTimes(1);
    expect(onSelect).not.toHaveBeenCalled();
  });

  it.each([
    [CAPTURE_MODES.FULL_PAGE, 'Quick Capture', CAPTURE_MODES.VISIBLE],
    [CAPTURE_MODES.VISIBLE, 'Screenshot All WebViews', CAPTURE_MODES.FULL_PAGE],
  ])('offers the other capture in the dropdown when %s is current', async (mode, title, other) => {
    const {onCapture, onSelect} = setup(mode);
    expect(screen.queryByTitle(title)).toBeNull();

    openOptions();
    fireEvent.click(await screen.findByTitle(title));

    expect(onSelect).toHaveBeenCalledExactlyOnceWith(other);
    expect(onCapture).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByTitle(title)).toBeNull());
  });
});
