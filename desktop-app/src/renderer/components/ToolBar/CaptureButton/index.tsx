import {Icon} from '@iconify/react';
import {CAPTURE_MODES, CaptureMode} from 'common/constants';
import Popover from 'renderer/components/Popover';
import {ToolbarAction} from '../primitives';

const OPTIONS: Record<
  CaptureMode,
  {label: string; title: string; description: string; icon: string}
> = {
  [CAPTURE_MODES.FULL_PAGE]: {
    label: 'Capture',
    title: 'Screenshot All WebViews',
    description: 'Full page on every device',
    icon: 'lucide:camera',
  },
  [CAPTURE_MODES.VISIBLE]: {
    label: 'Quick Capture',
    title: 'Quick Capture',
    description: 'Visible area on every device',
    icon: 'fluent:scan-camera-20-regular',
  },
};

interface Props {
  /** The capture the main button runs; the other one sits in the dropdown. */
  mode: CaptureMode;
  isCapturing: boolean;
  onCapture: () => void;
  /** Runs the other capture and makes it the main button. */
  onSelect: (mode: CaptureMode) => void;
}

export const CaptureButton = ({mode, isCapturing, onCapture, onSelect}: Props) => {
  const current = OPTIONS[mode];
  const otherMode =
    mode === CAPTURE_MODES.FULL_PAGE ? CAPTURE_MODES.VISIBLE : CAPTURE_MODES.FULL_PAGE;
  const other = OPTIONS[otherMode];

  return (
    <div className="flex shrink-0 items-center" data-testid="capture-button">
      <ToolbarAction
        onClick={onCapture}
        isActive={isCapturing}
        title={current.title}
        className="rounded-r-none pr-[5px]"
      >
        <Icon icon={current.icon} fontSize={15} />
        <span className="hidden xl:inline">{current.label}</span>
      </ToolbarAction>
      <Popover
        triggerTitle="More capture options"
        anchor="bottom end"
        className="w-[238px] p-[6px]"
        triggerClassName="flex h-[30px] w-[21px] items-center justify-center rounded-r-[7px] text-muted transition-colors hover:bg-hover hover:text-fg"
        trigger={
          <span className="pointer-events-none contents">
            <Icon icon="mdi:chevron-down" fontSize={13} />
          </span>
        }
      >
        {({close}) => (
          <button
            type="button"
            title={other.title}
            onClick={() => {
              close();
              onSelect(otherMode);
            }}
            className="flex w-full items-center gap-[10px] rounded-[7px] px-[10px] py-[7px] text-left text-[13px] text-fg hover:bg-hover focus:outline-none focus-visible:bg-hover"
          >
            <span className="pointer-events-none contents">
              <Icon icon={other.icon} fontSize={16} className="shrink-0 text-muted" />
              <span>
                {other.label}
                <span className="block text-[11.5px] text-muted">{other.description}</span>
              </span>
            </span>
          </button>
        )}
      </Popover>
    </div>
  );
};
