import {configureStore} from '@reduxjs/toolkit';
import {cleanup, fireEvent, render, screen} from '@testing-library/react';
import {Provider} from 'react-redux';
import rendererReducer, {setAddress} from 'renderer/store/features/renderer';
import AddressBar from '.';

vi.mock('./AuthModal', () => ({default: () => null}));
vi.mock('./BookmarkButton', () => ({default: () => null}));
vi.mock('./SitePermissions', () => ({default: () => null}));
vi.mock('./SiteToolsPopover', () => ({default: () => null}));
vi.mock('renderer/components/KeyboardShortcutsManager/useKeyboardShortcut', () => ({
  default: vi.fn(),
  SHORTCUT_CHANNEL: {},
}));

const ROOT = 'https://localhost:3001/';
const NESTED = 'https://localhost:3001/en/foo';

describe('Typed address Enter navigation (#1349)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(window.electron.store.get).mockImplementation((key) =>
      key === 'history'
        ? [
            {url: NESTED, title: 'Nested page', lastVisited: 2},
            {url: ROOT, title: 'Root page', lastVisited: 1},
          ]
        : ''
    );
  });

  afterEach(cleanup);

  it('navigates to the typed root URL even when a newer history entry contains it', () => {
    const store = configureStore({reducer: {renderer: rendererReducer}});
    store.dispatch(setAddress(NESTED));
    render(
      <Provider store={store}>
        <AddressBar />
      </Provider>
    );
    const input = screen.getByTestId('address-bar');

    fireEvent.change(input, {target: {value: ROOT}});
    // Any keydown opens the suggestion list, as typing in the field does.
    fireEvent.keyDown(input, {key: '1'});
    fireEvent.keyDown(input, {key: 'Enter'});

    expect(store.getState().renderer.address).toBe(ROOT);
  });
});
