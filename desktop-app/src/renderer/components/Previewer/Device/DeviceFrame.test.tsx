import {cleanup, render, screen} from '@testing-library/react';
import type {Device} from 'common/deviceList';
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import DeviceFrame from './DeviceFrame';

vi.mock('../Guides', () => ({
  __esModule: true,
  default: () => null,
}));

vi.mock('./DesignOverlay', () => ({
  __esModule: true,
  default: () => null,
}));

vi.mock('renderer/components/Spinner', () => ({
  __esModule: true,
  default: ({spinnerHeight}: {spinnerHeight?: number}) => (
    <span data-testid="spinner" data-height={spinnerHeight} />
  ),
}));

const device: Device = {
  id: '10001',
  name: 'iPhone SE',
  width: 375,
  height: 667,
  dpr: 2,
  userAgent: 'Mozilla/5.0',
  type: 'phone',
  isTouchCapable: true,
  isMobileCapable: true,
  capabilities: ['touch', 'mobile'],
  isCustom: false,
};

const baseProps = {
  device,
  width: 375,
  height: 667,
  zoomfactor: 1,
  rulerActive: false,
  navigation: {loading: false, error: null},
  screenshotInProgress: false,
  coordinates: {
    deltaX: 0,
    deltaY: 0,
    scrollX: 0,
    scrollY: 0,
    innerWidth: 375,
    innerHeight: 667,
  },
  darkMode: true,
  defaultGuides: [],
  designOverlay: undefined,
  resolution: '375x667' as const,
  isRestrictedMinimumDeviceSize: false,
  showBezel: false,
  showName: true,
  showDims: true,
  isRotated: false,
  simulationName: undefined,
  flashing: false,
  initialSrc: 'https://example.com',
  webviewRef: vi.fn(),
  toolbar: null,
};

describe('DeviceFrame header loading indicator', () => {
  beforeEach(() => {
    window.responsively = {
      ...window.responsively,
      webviewPreloadPath: '/preload.js',
    };
  });

  afterEach(cleanup);

  it('positions the loading spinner out of flow so toggling loading cannot shift the viewport', () => {
    const {container, rerender} = render(<DeviceFrame {...baseProps} />);

    const labelRow = container.querySelector('[data-device-label="iPhone SE"]');
    expect(labelRow).toBeInTheDocument();
    expect(labelRow).toHaveClass('relative', 'pr-6');
    expect(screen.queryByTestId('device-loading-spinner')).not.toBeInTheDocument();

    rerender(<DeviceFrame {...baseProps} navigation={{loading: true, error: null}} />);

    const indicator = screen.getByTestId('device-loading-spinner');
    expect(labelRow).toContainElement(indicator);
    expect(indicator).toHaveClass('absolute', 'right-0', 'top-1/2', '-translate-y-1/2');
    expect(indicator).toContainElement(screen.getByTestId('spinner'));
    expect(screen.getByTestId('spinner')).toHaveAttribute('data-height', '20');

    rerender(<DeviceFrame {...baseProps} navigation={{loading: false, error: null}} />);
    expect(screen.queryByTestId('device-loading-spinner')).not.toBeInTheDocument();
  });

  it('keeps the out-of-flow loading indicator anchored to the label row even when name and dims are hidden', () => {
    const {container} = render(
      <DeviceFrame
        {...baseProps}
        showName={false}
        showDims={false}
        navigation={{loading: true, error: null}}
      />
    );

    const labelRow = container.querySelector('[data-device-label="iPhone SE"]');
    const indicator = screen.getByTestId('device-loading-spinner');
    expect(labelRow).toHaveClass('relative');
    expect(labelRow).toContainElement(indicator);
    expect(indicator).toHaveClass('absolute', 'right-0', 'top-1/2', '-translate-y-1/2');
  });
});
