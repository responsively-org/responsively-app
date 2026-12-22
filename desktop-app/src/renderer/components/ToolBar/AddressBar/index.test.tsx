import {configureStore} from '@reduxjs/toolkit';
import {act, cleanup, createEvent, fireEvent, render, screen} from '@testing-library/react';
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

describe('URL drag and drop', () => {
  const renderAddressBar = (address = 'https://current.example/') => {
    const store = configureStore({reducer: {renderer: rendererReducer}});
    store.dispatch(setAddress(address));
    render(
      <Provider store={store}>
        <AddressBar />
      </Provider>
    );
    const input = screen.getByTestId('address-bar');
    const overlay = screen.getByText('Drop URL Here').parentElement!;
    const container = overlay.parentElement!;
    return {store, input, overlay, container};
  };

  const makeDataTransfer = (data: Record<string, string>, types = Object.keys(data)) => ({
    types,
    dropEffect: 'none',
    getData: (type: string) => data[type] ?? '',
  });

  const dispatchDragLeave = (
    target: Element,
    dataTransfer: ReturnType<typeof makeDataTransfer>,
    relatedTarget: EventTarget | null
  ) => {
    const event = createEvent.dragLeave(target);
    Object.defineProperty(event, 'dataTransfer', {value: dataTransfer});
    Object.defineProperty(event, 'relatedTarget', {value: relatedTarget});
    fireEvent(target, event);
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it('keeps the drop overlay visible across child transitions and hides it when leaving the bar', () => {
    const {input, overlay, container} = renderAddressBar();
    const dataTransfer = makeDataTransfer({'text/uri-list': 'https://dropped.example/'});

    expect(overlay).toHaveClass('opacity-0', 'pointer-events-none');

    fireEvent.dragEnter(container, {dataTransfer});
    expect(overlay).toHaveClass('opacity-100', 'pointer-events-auto');

    // Moving from the outer wrapper into the input or overlay fires dragLeave
    // with a relatedTarget inside the address bar — the hint must stay visible.
    fireEvent.dragEnter(input, {dataTransfer});
    dispatchDragLeave(container, dataTransfer, input);
    expect(overlay).toHaveClass('opacity-100', 'pointer-events-auto');

    fireEvent.dragEnter(overlay, {dataTransfer});
    dispatchDragLeave(input, dataTransfer, overlay);
    expect(overlay).toHaveClass('opacity-100', 'pointer-events-auto');

    // Leaving to an element outside the address bar hides the hint immediately.
    dispatchDragLeave(overlay, dataTransfer, document.body);
    expect(overlay).toHaveClass('opacity-0', 'pointer-events-none');

    // Leaving the window altogether (relatedTarget === null) also hides the hint.
    fireEvent.dragEnter(container, {dataTransfer});
    expect(overlay).toHaveClass('opacity-100', 'pointer-events-auto');
    dispatchDragLeave(container, dataTransfer, null);
    expect(overlay).toHaveClass('opacity-0', 'pointer-events-none');
  });

  it('cancels dragover across the whole address bar so drops are accepted anywhere on it', () => {
    const {overlay, container} = renderAddressBar();
    const dataTransfer = makeDataTransfer({'text/uri-list': 'https://dropped.example/'});

    const dragOverEvent = createEvent.dragOver(container);
    Object.defineProperty(dragOverEvent, 'dataTransfer', {value: dataTransfer});
    fireEvent(container, dragOverEvent);

    expect(dragOverEvent.defaultPrevented).toBe(true);
    expect(dataTransfer.dropEffect).toBe('copy');
    expect(overlay).toHaveClass('opacity-100', 'pointer-events-auto');
  });

  it('opens a URL dropped from text/uri-list even when text/plain holds link text', () => {
    const {store, input, overlay, container} = renderAddressBar();
    const dataTransfer = makeDataTransfer({
      'text/uri-list': '# Browser comment\r\nhttps://dropped.example/product\r\n',
      'text/plain': 'Product link title',
    });

    input.focus();
    fireEvent.dragEnter(container, {dataTransfer});
    fireEvent.drop(overlay, {dataTransfer});

    expect(store.getState().renderer.address).toBe('https://dropped.example/product');
    expect(input).toHaveValue('https://dropped.example/product');
    expect(input).not.toHaveFocus();
    expect(overlay).toHaveClass('opacity-0', 'pointer-events-none');
  });

  it('falls back to trimmed text/plain and ignores non-http(s) drops', () => {
    const {store, input, overlay, container} = renderAddressBar();

    const plainData = makeDataTransfer({'text/plain': '  https://plain.example/page  '});
    fireEvent.dragEnter(container, {dataTransfer: plainData});
    fireEvent.drop(container, {dataTransfer: plainData});

    expect(store.getState().renderer.address).toBe('https://plain.example/page');
    expect(input).toHaveValue('https://plain.example/page');

    const invalidData = makeDataTransfer({'text/plain': 'javascript:alert(1)'});
    fireEvent.dragEnter(container, {dataTransfer: invalidData});
    fireEvent.drop(container, {dataTransfer: invalidData});

    expect(store.getState().renderer.address).toBe('https://plain.example/page');
    expect(overlay).toHaveClass('opacity-0', 'pointer-events-none');
  });

  it('ignores drags started inside the address bar itself and non-URL file drags', () => {
    const {input, overlay, container} = renderAddressBar();
    const urlData = makeDataTransfer({'text/plain': 'https://current.example/'});

    fireEvent.dragStart(input, {dataTransfer: urlData});
    fireEvent.dragEnter(container, {dataTransfer: urlData});
    const internalOver = createEvent.dragOver(container);
    Object.defineProperty(internalOver, 'dataTransfer', {value: urlData});
    fireEvent(container, internalOver);

    expect(overlay).toHaveClass('opacity-0');
    expect(internalOver.defaultPrevented).toBe(false);

    fireEvent.dragEnd(input);

    const fileData = makeDataTransfer({}, ['Files']);
    fireEvent.dragEnter(container, {dataTransfer: fileData});
    expect(overlay).toHaveClass('opacity-0');
  });

  it('clears the drop overlay if a drag ends outside the bar without firing dragLeave', () => {
    const {overlay, container} = renderAddressBar();
    const dataTransfer = makeDataTransfer({'text/uri-list': 'https://dropped.example/'});

    fireEvent.dragEnter(container, {dataTransfer});
    expect(overlay).toHaveClass('opacity-100', 'pointer-events-auto');

    fireEvent.mouseMove(window);
    expect(overlay).toHaveClass('opacity-0', 'pointer-events-none');

    fireEvent.dragEnter(container, {dataTransfer});
    expect(overlay).toHaveClass('opacity-100', 'pointer-events-auto');

    fireEvent.dragEnd(window);
    expect(overlay).toHaveClass('opacity-0', 'pointer-events-none');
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
