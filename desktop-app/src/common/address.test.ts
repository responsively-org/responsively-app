import {describe, expect, it} from 'vitest';
import {addProtocol} from './address';

describe('addProtocol', () => {
  it.each([
    ['example.com', 'https://example.com'],
    ['example.com:8080/a?b=c#d', 'https://example.com:8080/a?b=c#d'],
    ['192.168.1.5:3000', 'https://192.168.1.5:3000'],
  ])('uses https for %s', (address, expected) => {
    expect(addProtocol(address)).toBe(expected);
  });

  it.each([
    'localhost',
    'localhost:3000/start',
    'LOCALHOST:3000',
    'app.localhost:3000',
    'user:pass@localhost:3000',
    '127.0.0.1:8080/page',
    '[::1]:3000',
  ])('uses http for the local address %s', (address) => {
    expect(addProtocol(address)).toBe(`http://${address}`);
  });

  it.each([
    'example.com/login?next=https://app.example.com/home',
    'example.com/login?next=http://localhost:3000',
    'example.com/localhost-setup',
    'notlocalhost.com',
  ])('ignores a URL or "localhost" outside the host of %s', (address) => {
    expect(addProtocol(address)).toBe(`https://${address}`);
  });

  it('uses http for a local address with a URL in its query', () => {
    expect(addProtocol('localhost:3000/login?next=https://example.com')).toBe(
      'http://localhost:3000/login?next=https://example.com'
    );
  });

  it.each(['http://example.com', 'https://localhost:3000', 'file:///tmp/index.html'])(
    'keeps %s as it is',
    (address) => {
      expect(addProtocol(address)).toBe(address);
    }
  );
});
