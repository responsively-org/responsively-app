import {describe, expect, it} from 'vitest';
import {getRequestingOrigin} from './requesting-origin';

describe('getRequestingOrigin', () => {
  it('uses the origin of the requesting frame', () => {
    expect(getRequestingOrigin({requestingUrl: 'https://iframe.example/widget?a=1'})).toBe(
      'https://iframe.example'
    );
  });

  it('drops the trailing slash Electron adds to securityOrigin', () => {
    expect(
      getRequestingOrigin({
        requestingUrl: 'https://iframe.example/widget',
        securityOrigin: 'https://iframe.example/',
      })
    ).toBe('https://iframe.example');
  });

  it('identifies srcdoc and about:blank frames when securityOrigin is available', () => {
    expect(
      getRequestingOrigin({requestingUrl: 'about:srcdoc', securityOrigin: 'https://page.example/'})
    ).toBe('https://page.example');
  });

  it('keeps local files promptable', () => {
    expect(getRequestingOrigin({requestingUrl: 'file:///home/me/index.html'})).toBe('file://');
    expect(
      getRequestingOrigin({
        requestingUrl: 'file:///home/me/index.html',
        securityOrigin: 'file:///',
      })
    ).toBe('file://');
  });

  it('returns null when there is no usable origin', () => {
    expect(getRequestingOrigin({requestingUrl: 'about:srcdoc'})).toBeNull();
    expect(getRequestingOrigin({requestingUrl: 'data:text/html,hi'})).toBeNull();
    expect(getRequestingOrigin({requestingUrl: ''})).toBeNull();
    expect(getRequestingOrigin({})).toBeNull();
  });
});
