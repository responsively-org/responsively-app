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

  const renderAddressBar = () => {
    const store = configureStore({reducer: {renderer: rendererReducer}});
    store.dispatch(setAddress(NESTED));
    render(
      <Provider store={store}>
        <AddressBar />
      </Provider>
    );
    return {store, input: screen.getByTestId('address-bar')};
  };

  it('navigates to the typed root URL even when a newer history entry contains it', () => {
    const {store, input} = renderAddressBar();

    fireEvent.change(input, {target: {value: ROOT}});
    // Any keydown opens the suggestion list, as typing in the field does.
    fireEvent.keyDown(input, {key: '1'});
    fireEvent.keyDown(input, {key: 'Enter'});

    expect(store.getState().renderer.address).toBe(ROOT);
  });

  it.each(['', '   '])('restores the current URL without navigating on Enter for %j', (value) => {
    const {store, input} = renderAddressBar();
    const before = store.getState().renderer;
    fireEvent.keyDown(input, {key: 'Backspace'});
    fireEvent.change(input, {target: {value}});
    fireEvent.keyDown(input, {key: 'Enter'});

    expect(input).toHaveValue(NESTED);
    expect(store.getState().renderer.addressRevision).toBe(before.addressRevision);
  });

  it.each([
    [
      'example.com/login?next=https://app.example.com/home',
      'https://example.com/login?next=https://app.example.com/home',
    ],
    ['example.com/login?next=localhost', 'https://example.com/login?next=localhost'],
    ['  https://example.com/  ', 'https://example.com/'],
  ])('opens %j as %s', (value, expected) => {
    const {store, input} = renderAddressBar();
    fireEvent.change(input, {target: {value}});
    fireEvent.keyDown(input, {key: 'Enter'});
    fireEvent.keyDown(input, {key: 'Enter'});

    expect(store.getState().renderer.address).toBe(expected);
  });

  it('still opens a suggestion explicitly selected after clearing the field', () => {
    const {store, input} = renderAddressBar();
    fireEvent.keyDown(input, {key: 'Backspace'});
    fireEvent.change(input, {target: {value: ''}});
    fireEvent.keyDown(input, {key: 'ArrowDown'});
    fireEvent.keyDown(input, {key: 'ArrowDown'});
    fireEvent.keyDown(input, {key: 'Enter'});

    expect(store.getState().renderer.address).toBe(ROOT);
  });
});
