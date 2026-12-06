import {Icon} from '@iconify/react';
import cx from 'classnames';
import {useRef} from 'react';
import {useDispatch, useSelector} from 'react-redux';
import {Device} from 'common/deviceList';
import Popover from 'renderer/components/Popover';
import {useDeviceScreenshot} from 'renderer/hooks/useScreenshot';
import type {RootState} from 'renderer/store';
import {
  selectEventMirroringEnabled,
  setEventMirroring,
} from 'renderer/store/features/event-mirroring';
import {
  overlayModeOf,
  setOverlayImage,
  setOverlayMode,
  setOverlayOpacity,
  toggleDesignOverlay,
  type DesignOverlayState,
  type ViewResolution,
} from 'renderer/store/features/design-overlay';
import {ColorBlindnessTools} from './ColorBlindnessTools';

interface Props {
  getWebview: () => Electron.WebviewTag | null;
  device: Device;
  setScreenshotInProgress: (value: boolean) => void;
  onCaptured: () => void;
  onSimulationChange: (name: string | undefined) => void;
  openDevTools: () => void;
  toggleRuler: () => void;
  rulerActive: boolean;
  /** Controlled: the device's individual-rotation state lives in the store. */
  rotated: boolean;
  onRotate: (state: boolean) => void;
  onIndividualLayoutHandler: (device: Device) => void;
  isIndividualLayout: boolean;
  isDeviceRotationEnabled: boolean;
  designOverlay: DesignOverlayState | undefined;
  resolution: ViewResolution;
  /** Width the grid toolbar may use; actions that don't fit move into "More". */
  previewWidth: number;
  /**
   * Grid tools are a flat single row above the page; the canvas pill floats
   * centered below the device and shows for the selected or focused frame.
   */
  variant: 'grid' | 'canvas';
}

interface PillButtonProps {
  title: string;
  isActive?: boolean;
  isLoading?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}

/** Width of one 28px action plus the 2px gap that follows it. */
const ACTION_SLOT = 30;
/** Vision simulation and "More" always stay in the row. */
const FIXED_ACTIONS = 2;

/**
 * How many of the collapsible actions fit in one row of `width` pixels,
 * next to the two fixed ones. The rest are listed in the "More" popover.
 */
export const visibleActionCount = (width: number, total: number): number => {
  const slots = Math.floor((width + 2) / ACTION_SLOT);
  return Math.max(0, Math.min(total, slots - FIXED_ACTIONS));
};

interface DeviceAction {
  title: string;
  icon: string;
  onClick: () => void;
  isActive?: boolean;
  isLoading?: boolean;
  disabled?: boolean;
}

/** 28px action in the device toolbar (Hybrid Studio design). */
const PillButton = ({
  title,
  isActive,
  isLoading = false,
  disabled = false,
  onClick,
  children,
}: PillButtonProps) => (
  <button
    type="button"
    title={title}
    aria-pressed={isActive}
    disabled={disabled}
    onClick={onClick}
    className={cx(
      'flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-[15px] transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-accent',
      isActive === true ? 'bg-accent-soft text-accent' : 'text-muted hover:bg-hover hover:text-fg',
      {'cursor-not-allowed opacity-40': disabled}
    )}
  >
    <span className="pointer-events-none contents">
      {isLoading ? <Icon icon="line-md:loading-twotone-loop" /> : children}
    </span>
  </button>
);

interface MoreItemProps {
  title: string;
  icon: string;
  /** Trailing check per the design; undefined renders no check at all. */
  checked?: boolean;
  disabled?: boolean;
  onClick: () => void;
}

/** Row inside the "More device tools" popover (216px panel per the design). */
const MoreItem = ({title, icon, checked, disabled = false, onClick}: MoreItemProps) => (
  <button
    type="button"
    data-testid="device-more-item"
    title={title}
    aria-pressed={checked}
    disabled={disabled}
    onClick={onClick}
    className={cx(
      'flex w-full items-center gap-2 rounded-[7px] px-[9px] py-[7px] text-[12.5px] whitespace-nowrap text-fg hover:bg-hover focus:outline-none',
      {'cursor-not-allowed opacity-40': disabled}
    )}
  >
    <span className="pointer-events-none contents">
      <Icon icon={icon} fontSize={14} className="text-muted" />
      {title}
      {checked !== undefined ? (
        <Icon
          icon="ic:round-check"
          fontSize={14}
          className={cx('ml-auto text-accent', {'opacity-0': !checked})}
        />
      ) : null}
    </span>
  </button>
);

const Toolbar = ({
  getWebview,
  device,
  setScreenshotInProgress,
  onCaptured,
  onSimulationChange,
  openDevTools,
  toggleRuler,
  rulerActive,
  rotated,
  onRotate,
  onIndividualLayoutHandler,
  isIndividualLayout,
  isDeviceRotationEnabled,
  designOverlay,
  resolution,
  previewWidth,
  variant,
}: Props) => {
  const dispatch = useDispatch();
  const eventMirroringEnabled = useSelector((state: RootState) =>
    selectEventMirroringEnabled(state, device.id)
  );
  const overlayFileInputRef = useRef<HTMLInputElement>(null);

  const onOverlayFilePicked = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset so picking the same file again still fires a change event.
    e.target.value = '';
    if (file === undefined || !file.type.startsWith('image/')) {
      return;
    }
    const reader = new FileReader();
    reader.onloadend = () => {
      dispatch(setOverlayImage({resolution, image: reader.result as string, fileName: file.name}));
    };
    reader.readAsDataURL(file);
  };
  const {
    quickScreenshot,
    fullScreenshot,
    quickLoading: screenshotLoading,
    fullLoading: fullScreenshotLoading,
  } = useDeviceScreenshot({
    getWebview,
    device,
    onFullPageCapturePending: setScreenshotInProgress,
    onCaptured,
  });

  const refreshView = () => {
    const webview = getWebview();
    if (webview) {
      webview.reload();
    }
  };

  const toggleEventMirroring = () =>
    dispatch(setEventMirroring({deviceIds: [device.id], enabled: !eventMirroringEnabled}));

  const toggleRulers = async () => {
    if (getWebview() === null) {
      return;
    }
    toggleRuler();
  };

  const rotate = async () => {
    onRotate(!rotated);
  };

  const scrollToTop = () => {
    const webview = getWebview();
    if (webview) {
      webview.executeJavaScript('window.scrollTo({ top: 0, behavior: "smooth" })', false);
    }
  };

  // Ordered by priority: when the row is too narrow, actions move into the
  // "More" popover from the end of this list.
  const actions: DeviceAction[] = [
    {title: 'Refresh this device', icon: 'ic:round-refresh', onClick: refreshView},
    {
      title: isDeviceRotationEnabled
        ? 'Rotate this device'
        : 'Rotation not available for non-mobile devices',
      icon: 'mdi:phone-rotate-landscape',
      disabled: !isDeviceRotationEnabled,
      isActive: isDeviceRotationEnabled ? rotated : undefined,
      onClick: rotate,
    },
    {
      title: 'Quick screenshot',
      icon: 'lucide:camera',
      isLoading: screenshotLoading,
      onClick: quickScreenshot,
    },
    {title: 'Open devtools', icon: 'ic:round-code', onClick: openDevTools},
    {title: 'Scroll to top', icon: 'ic:baseline-arrow-upward', onClick: scrollToTop},
    {
      title: 'Focus this device',
      icon: 'ic:round-fullscreen',
      isActive: isIndividualLayout,
      onClick: () => onIndividualLayoutHandler(device),
    },
    {
      title: 'Show rulers',
      icon: 'tdesign:measurement-1',
      isActive: rulerActive,
      onClick: toggleRulers,
    },
  ];
  const inlineCount =
    variant === 'grid' ? visibleActionCount(previewWidth, actions.length) : actions.length;
  const inlineActions = actions.slice(0, inlineCount);
  const overflowActions = actions.slice(inlineCount);

  return (
    <div
      data-testid="device-pill"
      className={cx(
        'z-30 flex items-center gap-[2px]',
        variant === 'grid'
          ? 'relative mb-1 w-max'
          : // Unselected canvas tools must not intercept neighbouring previews.
            'pointer-events-none absolute top-full left-1/2 mt-[10px] -translate-x-1/2 rounded-[9px] border border-line bg-panel p-[3px] opacity-0 shadow-elevated transition-opacity duration-150 group-focus-within:pointer-events-auto group-focus-within:opacity-100'
      )}
    >
      {inlineActions.map((action) => (
        <PillButton
          key={action.icon}
          title={action.title}
          disabled={action.disabled}
          isActive={action.isActive}
          isLoading={action.isLoading}
          onClick={action.onClick}
        >
          <Icon icon={action.icon} />
        </PillButton>
      ))}
      <ColorBlindnessTools getWebview={getWebview} onSimulationChange={onSimulationChange} />
      <Popover
        triggerTitle="More device tools"
        anchor="bottom start"
        triggerClassName="flex h-7 w-7 shrink-0 items-center justify-center rounded-[7px] text-[15px] text-muted transition-colors hover:bg-hover hover:text-fg data-open:bg-active focus:outline-none"
        className="w-[216px] p-[5px]"
        trigger={
          <span className="pointer-events-none contents">
            <Icon icon="carbon:overflow-menu-horizontal" />
          </span>
        }
      >
        {({close}) => (
          <>
            {overflowActions.map((action) => (
              <MoreItem
                key={action.icon}
                title={action.title}
                icon={action.icon}
                checked={action.isActive}
                disabled={action.disabled === true || action.isLoading === true}
                onClick={() => {
                  close();
                  action.onClick();
                }}
              />
            ))}
            {overflowActions.length > 0 ? (
              <div role="separator" className="mx-[5px] my-[5px] h-px bg-line" />
            ) : null}
            <MoreItem
              title="Full-page screenshot"
              icon="ic:outline-photo-camera"
              disabled={fullScreenshotLoading}
              onClick={() => {
                close();
                fullScreenshot();
              }}
            />
            <MoreItem
              title="Design overlay"
              icon="lucide:layers"
              checked={designOverlay?.enabled === true}
              onClick={() => dispatch(toggleDesignOverlay({resolution}))}
            />
            {designOverlay?.enabled === true ? (
              <div className="flex flex-col gap-[7px] pt-[2px] pr-[9px] pb-2 pl-[31px]">
                <div className="flex gap-1" role="group" aria-label="Overlay mode">
                  <button
                    type="button"
                    aria-pressed={overlayModeOf(designOverlay) === 'grid'}
                    onClick={() => dispatch(setOverlayMode({resolution, mode: 'grid'}))}
                    className={cx(
                      'h-[22px] rounded-md border px-[10px] text-[11px] focus:outline-none',
                      overlayModeOf(designOverlay) === 'grid'
                        ? 'border-overlay bg-overlay-soft text-overlay'
                        : 'border-line text-muted hover:bg-hover'
                    )}
                  >
                    <span className="pointer-events-none contents">Grid</span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={overlayModeOf(designOverlay) === 'image'}
                    onClick={() => {
                      // No image yet, or re-picking while already in image
                      // mode: straight to the native file picker.
                      if (designOverlay.image === '' || overlayModeOf(designOverlay) === 'image') {
                        overlayFileInputRef.current?.click();
                        return;
                      }
                      dispatch(setOverlayMode({resolution, mode: 'image'}));
                    }}
                    className={cx(
                      'h-[22px] rounded-md border px-[10px] text-[11px] focus:outline-none',
                      overlayModeOf(designOverlay) === 'image'
                        ? 'border-overlay bg-overlay-soft text-overlay'
                        : 'border-line text-muted hover:bg-hover'
                    )}
                  >
                    <span className="pointer-events-none contents">Design image</span>
                  </button>
                </div>
                <div className="flex items-center gap-[7px]">
                  <input
                    type="range"
                    min={10}
                    max={100}
                    aria-label="Overlay opacity"
                    value={designOverlay.opacity}
                    onChange={(e) =>
                      dispatch(
                        setOverlayOpacity({resolution, opacity: parseInt(e.target.value, 10)})
                      )
                    }
                    className="h-[14px] min-w-0 flex-1 accent-overlay"
                  />
                  <span className="w-[30px] text-right font-mono text-[10px] text-muted">
                    {designOverlay.opacity}%
                  </span>
                </div>
              </div>
            ) : null}
            <MoreItem
              title="Event mirroring"
              icon="fluent:plug-disconnected-24-regular"
              checked={eventMirroringEnabled}
              onClick={() => {
                close();
                toggleEventMirroring();
              }}
            />
          </>
        )}
      </Popover>
      {/* Outside the popover so it survives the panel closing mid-pick. */}
      <input
        ref={overlayFileInputRef}
        type="file"
        accept="image/*"
        aria-label="Design overlay image"
        className="hidden"
        onChange={onOverlayFilePicked}
      />
    </div>
  );
};

export default Toolbar;
