import path from 'path';
import {pathToFileURL} from 'url';
import {describe, expect, it} from 'vitest';
import {
  filePathFromUrl,
  isBrowserSyncUrl,
  isOpenableUrl,
  resolveLaunchUrl,
  withUrlToOpen,
} from './url-validation';

describe('isOpenableUrl', () => {
  it('accepts http, https and file URLs', () => {
    expect(isOpenableUrl('http://example.com')).toBe(true);
    expect(isOpenableUrl('https://example.com/path?q=1')).toBe(true);
    expect(isOpenableUrl('file:///Users/me/index.html')).toBe(true);
  });

  it('rejects other schemes', () => {
    expect(isOpenableUrl('javascript:alert(1)')).toBe(false);
    expect(isOpenableUrl('chrome://settings')).toBe(false);
    expect(isOpenableUrl('smb://server/share')).toBe(false);
    expect(isOpenableUrl('responsively://https://example.com')).toBe(false);
  });

  it('rejects non-URLs and empty input', () => {
    expect(isOpenableUrl('not a url')).toBe(false);
    expect(isOpenableUrl('')).toBe(false);
    expect(isOpenableUrl(undefined)).toBe(false);
  });

  it('does not memoize across calls', () => {
    expect(isOpenableUrl('https://example.com')).toBe(true);
    expect(isOpenableUrl('garbage')).toBe(false);
    expect(isOpenableUrl('https://example.com')).toBe(true);
  });
});

describe('resolveLaunchUrl', () => {
  it.each([
    'https://example.com/search?q=a+b&next=%2Fhome#results',
    'http://localhost:3000/?next=responsively://https://example.com',
    'file:///Users/me/site/index.html',
  ])('preserves %s with or without the extension prefix', (url) => {
    expect(resolveLaunchUrl(url)).toBe(url);
    expect(resolveLaunchUrl(`responsively://${url}`)).toBe(url);
  });

  it('restores a missing inner colon even when the query contains another URL', () => {
    expect(resolveLaunchUrl('responsively://https//example.com/?next=http://localhost/')).toBe(
      'https://example.com/?next=http://localhost/'
    );
  });

  it.each([
    undefined,
    '/path/to/electronmon',
    'https//example.com',
    'responsively://',
    'responsively://not a url',
    'responsively://javascript:alert(1)',
    'responsively://responsively://https://example.com',
  ])('rejects %s', (input) => {
    expect(resolveLaunchUrl(input)).toBeUndefined();
  });
});

describe('isBrowserSyncUrl', () => {
  const host = 'localhost:12719';

  it('accepts the BrowserSync client script and its socket', () => {
    expect(
      isBrowserSyncUrl('https://localhost:12719/browser-sync/browser-sync-client.js', host)
    ).toBe(true);
    expect(isBrowserSyncUrl('wss://localhost:12719/browser-sync/socket.io/?EIO=4', host)).toBe(
      true
    );
  });

  it.each([
    ['path', 'https://example.com/localhost:12719'],
    ['query', 'https://example.com/?next=localhost:12719'],
    ['fragment', 'https://example.com/#localhost:12719'],
    ['userinfo', 'https://localhost:12719@example.com/'],
    ['hostname suffix', 'https://notlocalhost:12719/'],
  ])('rejects another host that has the BrowserSync host in its %s', (_part, url) => {
    expect(isBrowserSyncUrl(url, host)).toBe(false);
  });

  it('rejects other localhost ports, other schemes and unparseable URLs', () => {
    expect(isBrowserSyncUrl('https://localhost:3000/', host)).toBe(false);
    expect(isBrowserSyncUrl('https://localhost/', host)).toBe(false);
    expect(isBrowserSyncUrl('http://localhost:12719/', host)).toBe(false);
    expect(isBrowserSyncUrl('localhost:12719', host)).toBe(false);
    expect(isBrowserSyncUrl('', host)).toBe(false);
  });
});

describe('withUrlToOpen', () => {
  const page = 'file:///app/renderer/index.html';
  // The renderer reads the value back the same way (preloadedState.ts).
  const readBack = (url: string) => new URL(url).searchParams.get('urlToOpen');

  it.each([
    ['several query parameters', 'https://example.com/search?q=shoes&page=2'],
    ['a plus sign', 'https://example.com/?q=a+b'],
    ['a fragment', 'https://example.com/docs#install'],
    ['percent-escapes', 'http://localhost:3000/?next=%2Fhome%3Fa%3D1&x=%26'],
    ['a plain URL', 'https://example.com/'],
    ['a file URL', 'file:///Users/me/site/index.html'],
  ])('passes a URL with %s to the renderer unchanged', (_case, url) => {
    const pageUrl = withUrlToOpen(page, url);
    expect(readBack(pageUrl)).toBe(url);
    expect(new URL(pageUrl).hash).toBe('');
  });

  it('leaves the page URL alone when there is nothing to open', () => {
    expect(withUrlToOpen(page)).toBe(page);
    expect(withUrlToOpen(page, '')).toBe(page);
  });
});

describe('filePathFromUrl', () => {
  const file = path.resolve('/Users/me/My Site (1)/café 100%/index.html');

  it.each([
    ['percent-escapes', ''],
    ['a query', '?theme=dark'],
    ['a fragment', '#about'],
  ])('finds the file behind a URL with %s', (_case, suffix) => {
    expect(filePathFromUrl(`${pathToFileURL(file).href}${suffix}`)).toBe(file);
  });

  it('accepts a typed path with spaces', () => {
    expect(filePathFromUrl(pathToFileURL(file).href.replaceAll('%20', ' '))).toBe(file);
  });

  it('takes a path that cannot be decoded literally', () => {
    const typed =
      process.platform === 'win32' ? 'C:/100% done/index.html' : '/100% done/index.html';
    const prefix = process.platform === 'win32' ? 'file:///' : 'file://';
    expect(filePathFromUrl(`${prefix}${typed}`)).toBe(typed);
  });
});
