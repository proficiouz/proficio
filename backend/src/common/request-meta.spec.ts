import { describe, expect, it } from 'vitest';
import {
  describeDevice,
  hashDevice,
  hashIp,
  maskIp,
} from './request-meta';

describe('request meta helpers', () => {
  it('masks IPv4 addresses for API responses', () => {
    expect(maskIp('203.0.113.42')).toBe('203.0.113.x');
  });

  it('masks IPv6 addresses for API responses', () => {
    expect(maskIp('2001:db8:85a3:8d3:1319:8a2e:370:7348')).toBe('2001:db8:85a3:…');
  });

  it('returns a dash when the IP is missing', () => {
    expect(maskIp(null)).toBe('—');
  });

  it('describes common browsers and operating systems', () => {
    expect(
      describeDevice(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120.0 Safari/537.36',
      ),
    ).toBe('Google Chrome · Windows');
    expect(
      describeDevice('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Safari/604.1'),
    ).toBe('Safari · iPhone');
  });

  it('hashes device strings deterministically and IPs with a pepper', () => {
    expect(hashDevice('UA')).toBe(hashDevice('UA'));
    expect(hashDevice('UA')).not.toBe(hashDevice('OTHER'));
    expect(hashIp('1.2.3.4', 'p1')).not.toBe(hashIp('1.2.3.4', 'p2'));
    expect(hashIp('1.2.3.4', 'p1')).toHaveLength(64);
  });
});
