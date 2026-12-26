const OPENABLE_PROTOCOLS = ['http:', 'https:', 'file:'];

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
