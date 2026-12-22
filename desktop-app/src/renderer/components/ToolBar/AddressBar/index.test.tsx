import {configureStore} from '@reduxjs/toolkit';
import {act, cleanup, fireEvent, render, screen} from '@testing-library/react';
import {IPC_MAIN_CHANNELS} from 'common/constants';
import {Provider} from 'react-redux';
import {webViewPubSub} from 'renderer/lib/pubsub';
import rendererReducer, {setAddress} from 'renderer/store/features/renderer';
import AddressBar from '.';

vi.mock('./AuthModal', () => ({default: () => null}));
vi.mock('./SuggestionList', () => ({default: () => null}));
vi.mock('./BookmarkButton', () => ({default: () => null}));
vi.mock('./SitePermissions', () => ({default: () => null}));
vi.mock('./SiteToolsPopover', () => ({default: () => null}));
vi.mock('renderer/components/KeyboardShortcutsManager/useKeyboardShortcut', () => ({
  default: vi.fn(),
  SHORTCUT_CHANNEL: {},
}));

describe('Home navigation', () => {
  const renderAddressBar = (address = 'https://current.example/') => {
    const store = configureStore({reducer: {renderer: rendererReducer}});
    store.dispatch(setAddress(address));
    render(
      <Provider store={store}>
        <AddressBar />
      </Provider>
    );
    return store;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(window.electron.store.get).mockReturnValue('https://home.example/');
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('opens the saved homepage without overwriting it or using an unfinished address', () => {
    const store = renderAddressBar();
    fireEvent.change(screen.getByTestId('address-bar'), {target: {value: 'unfinished draft'}});

    fireEvent.click(screen.getByRole('button', {name: 'Home'}));

    expect(store.getState().renderer.address).toBe('https://home.example/');
    expect(screen.getByTestId('address-bar')).toHaveValue('https://home.example/');
    expect(window.electron.store.set).not.toHaveBeenCalled();
    expect(screen.getByRole('button', {name: 'Home'})).not.toHaveAttribute('aria-pressed');
  });

  it('uses a homepage changed in settings since the toolbar mounted', () => {
    const store = renderAddressBar();
    vi.mocked(window.electron.store.get).mockReturnValue('localhost:3000/start');

    fireEvent.click(screen.getByRole('button', {name: 'Home'}));

    expect(store.getState().renderer.address).toBe('http://localhost:3000/start');
    expect(window.electron.store.set).not.toHaveBeenCalled();
  });

  it('requests a fresh homepage navigation when already home and restores the address field', () => {
    const navigate = vi.spyOn(webViewPubSub, 'publish');
    renderAddressBar('https://home.example/');
    fireEvent.change(screen.getByTestId('address-bar'), {target: {value: 'unfinished draft'}});

    fireEvent.click(screen.getByRole('button', {name: 'Home'}));

    expect(navigate).toHaveBeenCalledWith('home', 'https://home.example/');
    expect(screen.getByTestId('address-bar')).toHaveValue('https://home.example/');
    expect(window.electron.store.set).not.toHaveBeenCalled();
  });

  it('opens a local file homepage', () => {
    vi.mocked(window.electron.store.get).mockReturnValue('file:///tmp/home.html');
    const store = renderAddressBar();

    fireEvent.click(screen.getByRole('button', {name: 'Home'}));

    expect(store.getState().renderer.address).toBe('file:///tmp/home.html');
  });
});

describe('Permission prompts', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(cleanup);

  it('asks about a page and its iframe one after the other', () => {
    vi.mocked(window.electron.store.get).mockReturnValue('https://home.example/');
    render(
      <Provider store={configureStore({reducer: {renderer: rendererReducer}})}>
        <AddressBar />
      </Provider>
    );
    const onRequest = vi
      .mocked(window.electron.ipcRenderer.on)
      .mock.calls.find(([channel]) => channel === IPC_MAIN_CHANNELS.PERMISSION_REQUEST)![1];
    const page = {permission: 'geolocation', requestingOrigin: 'https://page.example'};
    const iframe = {permission: 'geolocation', requestingOrigin: 'https://iframe.example'};

    act(() => {
      onRequest(page);
      onRequest(iframe);
    });

    expect(screen.getByText(/https:\/\/page\.example requests/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: 'Allow'}));
    expect(window.electron.ipcRenderer.invoke).toHaveBeenLastCalledWith(
      IPC_MAIN_CHANNELS.PERMISSION_RESPONSE,
      {permissionRequest: page, allow: true}
    );

    expect(screen.getByText(/https:\/\/iframe\.example requests/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', {name: 'Block'}));
    expect(window.electron.ipcRenderer.invoke).toHaveBeenLastCalledWith(
      IPC_MAIN_CHANNELS.PERMISSION_RESPONSE,
      {permissionRequest: iframe, allow: false}
    );
    expect(screen.queryByText(/requests permission for/)).not.toBeInTheDocument();
  });
});
