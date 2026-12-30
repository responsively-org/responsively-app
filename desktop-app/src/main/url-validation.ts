import {fileURLToPath} from 'url';
import {PROTOCOL} from '../common/constants';

const OPENABLE_PROTOCOLS = ['http:', 'https:', 'file:'];
const DEEP_LINK_PREFIX = `${PROTOCOL}://`;

/**
 * Scheme allowlist for URLs that arrive from outside the app (CLI args,
 * protocol deep links, second-instance argv) before they reach the previews.
 */
export const isOpenableUrl = (arg?: string): boolean => {
  if (arg == null || arg === '') {
    return false;
  }
  try {
    return OPENABLE_PROTOCOLS.includes(new URL(arg).protocol);
  } catch {
    return false;
  }
};

/** Resolve a plain CLI URL or the browser extension's deep link before opening it. */
export const resolveLaunchUrl = (input?: string): string | undefined => {
  if (typeof input !== 'string') {
    return undefined;
  }

  // Some browsers drop the inner scheme's colon, e.g. responsively://https//example.com.
  const target = input.startsWith(DEEP_LINK_PREFIX)
    ? input.slice(DEEP_LINK_PREFIX.length).replace(/^(https?|file)\/\//i, '$1://')
    : input;
  return isOpenableUrl(target) ? target : undefined;
};

const BROWSER_SYNC_PROTOCOLS = ['https:', 'wss:'];

/**
 * Whether a URL points at the local BrowserSync server, whose self-signed
 * certificate is accepted. The host has to match exactly: the URL comes from
 * page content, so its path, query, fragment and userinfo prove nothing.
 * `wss:` is the BrowserSync socket, which raises its own certificate error.
 */
export const isBrowserSyncUrl = (url: string, browserSyncHost: string): boolean => {
  try {
    const {protocol, host} = new URL(url);
    return BROWSER_SYNC_PROTOCOLS.includes(protocol) && host === browserSyncHost;
  } catch {
    return false;
  }
};

/**
 * The renderer page URL with `urlToOpen` as its query parameter. The value is
 * read back with URLSearchParams, so it has to be encoded as a component:
 * encodeURI leaves `&`, `#` and `+` alone, which cut the URL at its first
 * `&`, move its fragment onto the renderer page and turn `+` into a space.
 */
export const withUrlToOpen = (pageUrl: string, urlToOpen?: string): string =>
  urlToOpen ? `${pageUrl}?urlToOpen=${encodeURIComponent(urlToOpen)}` : pageUrl;

/**
 * The path on disk behind a file:// URL: percent-escapes decoded, query and
 * fragment dropped. An address that can't be decoded (a typed folder name with
 * a bare `%`) is taken literally.
 */
export const filePathFromUrl = (fileUrl: string): string => {
  try {
    return fileURLToPath(fileUrl);
  } catch {
    const filePath = fileUrl.replace('file://', '');
    return process.platform === 'win32' ? filePath.replace(/^\//, '') : filePath;
  }
};
