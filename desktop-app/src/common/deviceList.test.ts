import {describe, expect, it} from 'vitest';
import {defaultDevices} from './deviceList';

describe('defaultDevices', () => {
  const safariDevices = defaultDevices
    .map(({name, userAgent}) => ({
      name,
      osVersion: userAgent.match(/CPU (?:iPhone )?OS (\d+)_/)?.[1],
      safariVersion: userAgent.match(/Version\/(\d+)\./)?.[1],
    }))
    .filter(({osVersion, safariVersion}) => osVersion && safariVersion);

  it.each(safariDevices)(
    '$name reports the Safari version of its iOS version',
    ({osVersion, safariVersion}) => {
      expect(safariVersion).toBe(osVersion);
    }
  );

  it.each(['iPhone 14', 'iPhone 14 Plus', 'iPhone 14 Pro'])('%s reports Safari 16', (name) => {
    const device = defaultDevices.find((d) => d.name === name);
    expect(device?.userAgent).toContain('Version/16.0 Mobile/15E148 Safari/604.1');
  });
});
