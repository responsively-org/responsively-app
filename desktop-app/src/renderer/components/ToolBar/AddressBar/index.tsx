import {Icon} from '@iconify/react';
import cx from 'classnames';
import {IPC_MAIN_CHANNELS, OpenUrlArgs} from 'common/constants';
import {AuthRequestArgs} from 'main/http-basic-auth';
import {PermissionRequestArg} from 'main/web-permissions/PermissionsManager';
import {DragEvent, KeyboardEventHandler, useCallback, useEffect, useRef, useState} from 'react';
import {useDispatch, useSelector} from 'react-redux';
import Button from 'renderer/components/Button';
import {webViewPubSub} from 'renderer/lib/pubsub';
import {DEFAULT_HOMEPAGE, normalizeHomepage} from 'renderer/lib/homepage';
import {selectAddress, selectPageTitle, setAddress} from 'renderer/store/features/renderer';
import useKeyboardShortcut, {
  SHORTCUT_CHANNEL,
} from 'renderer/components/KeyboardShortcutsManager/useKeyboardShortcut';
import AuthModal from './AuthModal';
import SuggestionList from './SuggestionList';
import Bookmark from './BookmarkButton';
import SitePermissionsDropdown from './SitePermissions';
import SiteToolsPopover from './SiteToolsPopover';
import {IconButton} from '../primitives';
import {NAVIGATION_EVENTS} from '../NavigationControls';

export const ADDRESS_BAR_EVENTS = {
  DELETE_COOKIES: 'DELETE_COOKIES',
  DELETE_STORAGE: 'DELETE_STORAGE',
  DELETE_CACHE: 'DELETE_CACHE',
};

const hasSupportedUrlDragType = (dataTransfer: DataTransfer | null): boolean => {
  if (!dataTransfer) return false;
  const types = Array.from(dataTransfer.types ?? []);
  return types.length === 0 || types.includes('text/uri-list') || types.includes('text/plain');
};

const extractDroppedUrl = (dataTransfer: DataTransfer): string | null => {
  const uriList = dataTransfer.getData('text/uri-list');
  const uriCandidate = uriList
    .split(/\r?\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0 && !line.startsWith('#'));
  const plainCandidate = dataTransfer.getData('text/plain').trim();

  for (const candidate of [uriCandidate, plainCandidate]) {
    if (!candidate) continue;
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.href;
      }
    } catch {
      // Try the next drag payload format.
    }
  }
  return null;
};

const AddressBar = () => {
  const inputRef = useRef<HTMLInputElement>(null);
  const isInternalDragRef = useRef<boolean>(false);
  const dragDepthRef = useRef<number>(0);
  const [typedAddress, setTypedAddress] = useState<string>('');
  const [isSuggesting, setIsSuggesting] = useState<boolean>(false);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);
  const [isFocused, setIsFocused] = useState(false);
  const [deleteStorageLoading, setDeleteStorageLoading] = useState<boolean>(false);
  const [deleteCookiesLoading, setDeleteCookiesLoading] = useState<boolean>(false);
  const [deleteCacheLoading, setDeleteCacheLoading] = useState<boolean>(false);
  // A page and its iframes can each have a request pending. The main process
  // sends each one only once, so they wait their turn rather than overwrite.
  const [permissionRequests, setPermissionRequests] = useState<PermissionRequestArg[]>([]);
  const permissionRequest: PermissionRequestArg | undefined = permissionRequests[0];
  const [authRequest, setAuthRequest] = useState<AuthRequestArgs | null>(null);
  const [showSitePermissions, setShowSitePermissions] = useState(false);
  const address = useSelector(selectAddress);
  const pageTitle = useSelector(selectPageTitle);
  const dispatch = useDispatch();

  useEffect(() => {
    if (address === typedAddress) {
      return;
    }
    setTypedAddress(address);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address]);

  const dispatchAddress = useCallback(
    (url?: string) => {
      let newAddress = url ?? typedAddress;
      if (!newAddress.trim()) {
        setTypedAddress(address);
        return;
      }
      if (newAddress.indexOf('://') === -1) {
        let protocol = 'https://';
        if (newAddress.indexOf('localhost') !== -1 || newAddress.indexOf('127.0.0.1') !== -1) {
          protocol = 'http://';
        }
        newAddress = protocol + newAddress;
      }
      if (url && url !== typedAddress) setTypedAddress(url);
      dispatch(setAddress(newAddress));
    },
    [address, dispatch, typedAddress]
  );

  useEffect(() => {
    const unsubscribers = [
      window.electron.ipcRenderer.on<PermissionRequestArg>(
        IPC_MAIN_CHANNELS.PERMISSION_REQUEST,
        (args) => {
          setPermissionRequests((pending) => [...pending, args]);
        }
      ),
      window.electron.ipcRenderer.on<AuthRequestArgs>(IPC_MAIN_CHANNELS.AUTH_REQUEST, (args) => {
        setAuthRequest(args);
      }),
      window.electron.ipcRenderer.on<OpenUrlArgs>(IPC_MAIN_CHANNELS.OPEN_URL, (args) => {
        dispatchAddress(args.url);
      }),
    ];

    return () => unsubscribers.forEach((unsubscribe) => unsubscribe?.());
  }, [dispatchAddress]);

  const permissionReqClickHandler = (allow: boolean) => {
    if (!permissionRequest) {
      return;
    }
    window.electron.ipcRenderer.invoke(IPC_MAIN_CHANNELS.PERMISSION_RESPONSE, {
      permissionRequest,
      allow,
    });
    setPermissionRequests((pending) => pending.slice(1));
  };

  const handleKeyDown: KeyboardEventHandler<HTMLInputElement> = (
    e: React.KeyboardEvent<HTMLInputElement>
  ) => {
    if (!isSuggesting && !['Escape', 'Enter'].includes(e.key)) {
      setIsSuggesting(true);
    } else if (e.key === 'Escape' && isSuggesting) {
      setIsSuggesting(false);
    } else if (e.key === 'Enter' && !isSuggesting) {
      dispatchAddress(typedAddress);
    }
  };

  const onEnter = (url?: string) => {
    dispatchAddress(url);
    inputRef.current?.blur();
  };

  useEffect(() => {
    if (!isDragOver) return undefined;
    const clearDragOver = () => {
      dragDepthRef.current = 0;
      setIsDragOver(false);
    };
    window.addEventListener('dragend', clearDragOver);
    window.addEventListener('drop', clearDragOver);
    window.addEventListener('mousemove', clearDragOver);
    return () => {
      window.removeEventListener('dragend', clearDragOver);
      window.removeEventListener('drop', clearDragOver);
      window.removeEventListener('mousemove', clearDragOver);
    };
  }, [isDragOver]);

  const handleDragStart = () => {
    isInternalDragRef.current = true;
  };

  const handleDragEnd = () => {
    isInternalDragRef.current = false;
    dragDepthRef.current = 0;
    setIsDragOver(false);
  };

  const handleDragEnter = (e: DragEvent) => {
    if (isInternalDragRef.current || !hasSupportedUrlDragType(e.dataTransfer)) {
      return;
    }
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDragOver(true);
  };

  const handleDragOver = (e: DragEvent) => {
    if (isInternalDragRef.current || !hasSupportedUrlDragType(e.dataTransfer)) {
      return;
    }
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
    if (dragDepthRef.current === 0) {
      dragDepthRef.current = 1;
    }
    if (!isDragOver) {
      setIsDragOver(true);
    }
  };

  const handleDragLeave = (e: DragEvent) => {
    if (isInternalDragRef.current) {
      return;
    }
    if (e.relatedTarget instanceof Node) {
      if (e.currentTarget.contains(e.relatedTarget)) {
        dragDepthRef.current = Math.max(1, dragDepthRef.current - 1);
        return;
      }
      dragDepthRef.current = 0;
      setIsDragOver(false);
      return;
    }
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e: DragEvent) => {
    dragDepthRef.current = 0;
    if (isInternalDragRef.current) {
      isInternalDragRef.current = false;
      setIsDragOver(false);
      return;
    }
    if (!hasSupportedUrlDragType(e.dataTransfer)) {
      setIsDragOver(false);
      return;
    }
    e.preventDefault();
    setIsDragOver(false);
    const droppedUrl = extractDroppedUrl(e.dataTransfer);
    if (droppedUrl) {
      setIsSuggesting(false);
      dispatchAddress(droppedUrl);
      inputRef.current?.blur();
    }
  };

  const deleteCookies = async () => {
    setDeleteCookiesLoading(true);
    await webViewPubSub.publish(ADDRESS_BAR_EVENTS.DELETE_COOKIES);
    setDeleteCookiesLoading(false);
  };

  const deleteStorage = async () => {
    setDeleteStorageLoading(true);
    await webViewPubSub.publish(ADDRESS_BAR_EVENTS.DELETE_STORAGE);
    setDeleteStorageLoading(false);
  };

  const deleteCache = async () => {
    setDeleteCacheLoading(true);
    await webViewPubSub.publish(ADDRESS_BAR_EVENTS.DELETE_CACHE);
    setDeleteCacheLoading(false);
  };

  const deleteAll = () => {
    deleteCache();
    deleteStorage();
    deleteCookies();
  };

  const handleEditUrl = () => {
    if (inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  };

  const navigateHome = () => {
    const homepage =
      normalizeHomepage(window.electron.store.get('homepage') ?? '') ?? DEFAULT_HOMEPAGE;
    setIsSuggesting(false);
    setTypedAddress(homepage);
    if (address === homepage) {
      webViewPubSub.publish(NAVIGATION_EVENTS.HOME, homepage);
    } else {
      dispatchAddress(homepage);
    }
  };

  useKeyboardShortcut(SHORTCUT_CHANNEL.DELETE_CACHE, deleteCache);
  useKeyboardShortcut(SHORTCUT_CHANNEL.DELETE_STORAGE, deleteStorage);
  useKeyboardShortcut(SHORTCUT_CHANNEL.DELETE_COOKIES, deleteCookies);
  useKeyboardShortcut(SHORTCUT_CHANNEL.DELETE_ALL, deleteAll);
  useKeyboardShortcut(SHORTCUT_CHANNEL.EDIT_URL, handleEditUrl);

  return (
    <>
      <div
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        // Keep dropdowns above device controls (z-30) and below the device manager (z-40).
        className="relative z-35 w-full grow"
      >
        <div className="absolute top-full left-2 z-50">
          <SitePermissionsDropdown
            currentAddress={address}
            isVisible={showSitePermissions}
            onClose={() => setShowSitePermissions(false)}
          />
        </div>

        {permissionRequest != null ? (
          <div className="absolute top-12 left-2 z-40 flex w-96 flex-col gap-8 rounded bg-white p-6 shadow-lg ring-1 ring-slate-500/40 focus:outline-none dark:bg-slate-900 dark:ring-white/40">
            <span>
              {permissionRequest.requestingOrigin} requests permission for: <br />
              <span className="flex justify-center font-bold capitalize">
                {permissionRequest.permission}
              </span>
            </span>
            <div className="flex justify-end">
              <div className="flex w-1/2 justify-around">
                <Button
                  onClick={() => {
                    permissionReqClickHandler(false);
                  }}
                  isActionButton
                >
                  Block
                </Button>
                <Button
                  onClick={() => {
                    permissionReqClickHandler(true);
                  }}
                  isActionButton
                >
                  Allow
                </Button>
              </div>
            </div>
          </div>
        ) : null}
        <div
          className={cx(
            'flex h-[34px] items-center gap-[6px] rounded-full border border-line-soft bg-input pr-[6px] pl-1',
            {'rounded-br-none rounded-bl-none': isSuggesting}
          )}
        >
          <SiteToolsPopover
            address={address}
            onShowPermissions={() => setShowSitePermissions(true)}
            actions={[
              {
                title: 'Delete Storage',
                label: 'Clear storage',
                icon: 'mdi:database-remove-outline',
                note: 'local + session',
                isLoading: deleteStorageLoading,
                run: deleteStorage,
              },
              {
                title: 'Delete Cookies',
                label: 'Clear cookies',
                icon: 'mdi:cookie-remove-outline',
                note: 'this site',
                isLoading: deleteCookiesLoading,
                run: deleteCookies,
              },
              {
                title: 'Clear Cache',
                label: 'Clear cache',
                icon: 'mdi:wifi-remove',
                note: 'network',
                isLoading: deleteCacheLoading,
                run: deleteCache,
              },
            ]}
          />
          <input
            ref={inputRef}
            type="text"
            data-testid="address-bar"
            className="min-w-0 flex-1 bg-transparent text-sm text-fg outline-none placeholder:text-muted"

            value={typedAddress}
            onChange={(e) => setTypedAddress(e.target.value)}
            onKeyDown={handleKeyDown}
            onBlur={() => {
              setIsFocused(false);
              setTimeout(() => {
                setIsSuggesting(false);
              }, 100);
            }}
            onSelect={(e) => {
              if (e.target === inputRef.current && !isFocused) {
                inputRef.current?.select();
                setIsFocused(true);
              }
            }}
          />
          <IconButton
            className="h-[26px]! w-[26px]! rounded-full text-[15px]"
            onClick={navigateHome}
            title="Homepage"
            aria-label="Home"
            data-testid="nav-home"
          >
            <Icon icon="mdi:home-outline" />
          </IconButton>
          <Bookmark pageTitle={pageTitle} currentAddress={address} />
        </div>
        <div
          className={cx(
            'absolute top-0 left-0 z-10 flex h-full w-full border-spacing-1 items-center justify-center gap-2 rounded-full border-2 border-dashed border-emerald-500 bg-emerald-200 duration-100 dark:bg-emerald-300 dark:text-slate-900',
            isDragOver ? 'pointer-events-auto opacity-100' : 'pointer-events-none opacity-0'
          )}
        >
          <Icon icon="mdi:plus" className="pointer-events-none" />
          <p className="pointer-events-none text-sm font-semibold">Drop URL Here</p>
        </div>
        {isSuggesting ? <SuggestionList match={typedAddress} onEnter={onEnter} /> : null}
      </div>
      <AuthModal
        isOpen={authRequest != null}
        onClose={() => setAuthRequest(null)}
        authInfo={authRequest}
      />
    </>
  );
};

export default AddressBar;
