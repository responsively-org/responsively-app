import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import SuggestionList, {HistoryItem} from './SuggestionList';

const ROOT = 'https://localhost:3001/';
const NESTED = 'https://localhost:3001/en/foo';

const historyItem = (url: string, title: string, lastVisited: number): HistoryItem => ({
  url,
  title,
  lastVisited,
});

// Newest-first, the order appendHistory writes.
const history = [historyItem(NESTED, 'Nested page', 2), historyItem(ROOT, 'Root page', 1)];

const renderList = (match: string, items: HistoryItem[] = history) => {
  const onEnter = vi.fn();
  vi.mocked(window.electron.store.get).mockImplementation((key) =>
    key === 'history' ? items : undefined
  );
  const view = render(<SuggestionList match={match} onEnter={onEnter} />);
  return {onEnter, ...view};
};

describe('SuggestionList keyboard navigation', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it('submits the typed address on Enter instead of a newer entry that merely contains it', () => {
    const {onEnter} = renderList(ROOT);

    fireEvent.keyDown(document, {key: 'Enter'});

    expect(onEnter).toHaveBeenCalledWith(undefined);
  });

  it('navigates to the highlighted suggestion after ArrowDown', () => {
    const {onEnter} = renderList(ROOT);

    fireEvent.keyDown(document, {key: 'ArrowDown'});
    fireEvent.keyDown(document, {key: 'Enter'});
    expect(onEnter).toHaveBeenLastCalledWith(NESTED);

    fireEvent.keyDown(document, {key: 'ArrowDown'});
    fireEvent.keyDown(document, {key: 'Enter'});
    expect(onEnter).toHaveBeenLastCalledWith(ROOT);
  });

  it('clears the highlight with ArrowUp so Enter submits the typed address again', () => {
    const {onEnter} = renderList(ROOT);

    fireEvent.keyDown(document, {key: 'ArrowDown'});
    fireEvent.keyDown(document, {key: 'ArrowUp'});
    fireEvent.keyDown(document, {key: 'Enter'});

    expect(onEnter).toHaveBeenCalledWith(undefined);
  });

  it('does not move the highlight past the ends of the list', () => {
    const {onEnter} = renderList('nested');

    fireEvent.keyDown(document, {key: 'ArrowUp'});
    fireEvent.keyDown(document, {key: 'ArrowDown'});
    fireEvent.keyDown(document, {key: 'ArrowDown'});
    fireEvent.keyDown(document, {key: 'Enter'});

    expect(onEnter).toHaveBeenCalledWith(NESTED);
  });

  it('resets the highlight when the typed text changes', () => {
    const onEnter = vi.fn();
    vi.mocked(window.electron.store.get).mockImplementation((key) =>
      key === 'history' ? history : undefined
    );
    const {rerender} = render(<SuggestionList match={ROOT} onEnter={onEnter} />);

    fireEvent.keyDown(document, {key: 'ArrowDown'});
    rerender(<SuggestionList match="foo" onEnter={onEnter} />);
    fireEvent.keyDown(document, {key: 'Enter'});

    expect(onEnter).toHaveBeenCalledWith(undefined);
  });

  it('still navigates to a suggestion that is clicked', () => {
    const {onEnter} = renderList(ROOT);

    fireEvent.click(screen.getByText('Nested page'));

    expect(onEnter).toHaveBeenCalledWith(NESTED);
  });
});
