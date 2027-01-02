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
    '$name reports the expected iOS major version for Safari',
    ({osVersion, safariVersion}) => {
      // Safari 26 and later freeze the iOS token at 18.x for compatibility.
      expect(osVersion).toBe(Number(safariVersion) >= 26 ? '18' : safariVersion);
    }
  );

  it.each(['iPhone 14', 'iPhone 14 Plus', 'iPhone 14 Pro'])('%s reports Safari 16', (name) => {
    const device = defaultDevices.find((d) => d.name === name);
    expect(device?.userAgent).toContain('Version/16.0 Mobile/15E148 Safari/604.1');
  });

  it.each(['iPhone Duo', 'iPhone Duo (Unfolded)'])('%s reports Safari 27', (name) => {
    const device = defaultDevices.find((d) => d.name === name);
    expect(device?.userAgent).toContain('CPU iPhone OS 18_7');
    expect(device?.userAgent).toContain('Version/27.0 Mobile/15E148 Safari/604.1');
  });
});
