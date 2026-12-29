import {useCallback, useEffect, useMemo, useState} from 'react';
import cx from 'classnames';

export interface HistoryItem {
  title: string;
  url: string;
  lastVisited: number;
}

interface Props {
  match: string;
  onEnter: (url?: string) => void;
}

// -1 means no suggestion is highlighted, so Enter submits the typed address.
const NO_SELECTION = -1;

const SuggestionList = ({match, onEnter}: Props) => {
  const [activeIndex, setActiveIndex] = useState<number>(NO_SELECTION);
  const [history] = useState<HistoryItem[]>(window.electron.store.get('history'));

  const suggestions = useMemo(() => {
    return history
      .filter((item) => {
        return `${item.title}-${item.url}`.toLowerCase().includes(match.toLowerCase());
      })
      .slice(0, 10);
  }, [match, history]);

  // A highlight only applies to the text it was chosen for. Without this,
  // continuing to type can leave the old index pointing at a different URL.
  useEffect(() => {
    setActiveIndex(NO_SELECTION);
  }, [match]);

  const keyDownHandler = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        const selected = activeIndex >= 0 ? suggestions[activeIndex] : undefined;
        // No highlighted suggestion means the typed address is what the user
        // asked for. Auto-picking the first history match navigated to any
        // newer URL that merely contains the typed text (#1349).
        onEnter(selected != null ? selected.url : undefined);
        return;
      }
      if (e.key === 'ArrowUp') {
        if (activeIndex <= NO_SELECTION) {
          return;
        }
        setActiveIndex(activeIndex - 1);
      }
      if (e.key === 'ArrowDown') {
        if (activeIndex >= suggestions.length - 1) {
          return;
        }
        setActiveIndex(activeIndex + 1);
      }
    },
    [activeIndex, suggestions, onEnter]
  );

  useEffect(() => {
    document.addEventListener('keydown', keyDownHandler);
    return () => {
      document.removeEventListener('keydown', keyDownHandler);
    };
  }, [keyDownHandler]);

  return (
    <div className="absolute z-20 flex w-full flex-col items-start rounded-b-lg bg-white pb-2 shadow-lg dark:bg-slate-900">
      {suggestions.map(({title, url}, idx) => (
        <button
          onClickCapture={() => {
            onEnter(url);
          }}
          className={cx(
            'pointer-events-auto flex w-full items-center gap-2 py-1 pr-8 pl-2 hover:bg-slate-200 dark:hover:bg-slate-700',
            {'bg-slate-200 dark:bg-slate-700': activeIndex === idx}
          )}
          type="button"
          key={url}
        >
          <span>
            <img
              src={`https://t0.gstatic.com/faviconV2?client=SOCIAL&type=FAVICON&fallback_opts=TYPE,SIZE,URL&url=${url}&size=64`}
              className="w-4 rounded-md"
              alt="favicon"
            />
          </span>
          <span className="flex flex-row gap-1 overflow-hidden">
            <span className="overflow-hidden text-ellipsis whitespace-nowrap">{title}</span>-
            <span className="max-w-2/5 overflow-hidden text-ellipsis whitespace-nowrap text-blue-500">
              {url}
            </span>
          </span>
        </button>
      ))}
    </div>
  );
};

export default SuggestionList;
