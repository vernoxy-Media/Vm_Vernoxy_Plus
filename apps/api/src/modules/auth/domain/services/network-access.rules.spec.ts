import { decideNetworkAccess, isInNetworks, normalizeIp, parseNetwork, suggestedNetwork, type NetworkAccessState } from './network-access.rules';

const now = new Date('2026-12-31T10:00:00Z');
const OFFICE = '203.0.113.7';
const HOME = '198.51.100.20';
const state = (over: Partial<NetworkAccessState> = {}): NetworkAccessState => ({
  mode: 'enforce',
  allowed_networks: [{ network: OFFICE, label: 'Office' }],
  is_admin: false,
  remote_access_until: null,
  ...over,
});

describe('decideNetworkAccess', () => {
  it.each([
    ['office address', state(), OFFICE, true, 'office'],
    ['home address', state(), HOME, false, 'outside'],
    ['address the server cannot trust', state(), null, false, 'outside'],
    ['admin at home', state({ is_admin: true }), HOME, true, 'admin'],
    ['remote access still running', state({ remote_access_until: new Date('2026-12-31T10:00:01Z') }), HOME, true, 'remote'],
    ['remote access just ended', state({ remote_access_until: now }), HOME, false, 'outside'],
    ['record only', state({ mode: 'monitor' }), HOME, true, 'outside'],
    ['switched off', state({ mode: 'off' }), HOME, true, 'off'],
  ])('%s', (_name, s, ip, allowed, reason) => {
    expect(decideNetworkAccess(s, ip, now)).toEqual({ allowed, reason });
  });
});

describe('networks', () => {
  const list = [{ network: '203.0.113.16/28', label: '' }, { network: '2001:db8:1:2::/64', label: '' }];
  it('matches ranges of both kinds and nothing next to them', () => {
    expect(isInNetworks('203.0.113.31', list)).toBe(true);
    expect(isInNetworks('203.0.113.32', list)).toBe(false);
    expect(isInNetworks('2001:db8:1:2:aaaa::9', list)).toBe(true);
    expect(isInNetworks('2001:db8:1:3::9', list)).toBe(false);
  });

  it('writes an address in one way', () => {
    expect(normalizeIp('::ffff:203.0.113.7')).toBe(OFFICE);
    expect(normalizeIp('2001:0DB8:0:0::1')).toBe('2001:db8::1');
    expect(normalizeIp('not an ip')).toBeNull();
    expect(normalizeIp('')).toBeNull();
  });

  it('suggests the whole /64 for IPv6', () => {
    expect(suggestedNetwork(OFFICE)).toBe(OFFICE);
    expect(suggestedNetwork('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe('2001:db8:1:2::/64');
    expect(suggestedNetwork('2001:db8::1')).toBe('2001:db8::/64');
  });

  it.each(['192.168.1.18', '10.0.0.1', '172.29.192.1', '127.0.0.1', '::1', 'fe80::1', '203.0.113.7/8', '203.0.113.7/33', '203.0.113.7/', '2001:db8::/16', '0.0.0.0/0', 'office', '1.2.3.4/24/2'])(
    'refuses %s',
    (text) => expect(parseNetwork(text)).toHaveProperty('error'),
  );

  it.each([[' 203.0.113.7 ', OFFICE], ['203.0.113.7/32', OFFICE], ['203.0.113.16/28', '203.0.113.16/28'], ['2001:DB8:1:2::/64', '2001:db8:1:2::/64']])('accepts %s', (text, network) =>
    expect(parseNetwork(text)).toEqual({ network }),
  );
});
