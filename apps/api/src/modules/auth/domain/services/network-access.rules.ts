import { BlockList, isIP } from 'net';

/** off = no check, monitor = only record who would be blocked, enforce = block. */
export type NetworkAccessMode = 'off' | 'monitor' | 'enforce';

export interface AllowedNetwork {
  /** One address (203.0.113.7) or a range (203.0.113.0/28, 2001:db8:1::/64). */
  network: string;
  label: string;
}

export interface NetworkAccessState {
  mode: NetworkAccessMode;
  allowed_networks: AllowedNetwork[];
  is_admin: boolean;
  remote_access_until: Date | null;
}

export type NetworkAccessReason = 'off' | 'admin' | 'remote' | 'office' | 'outside';

export const NETWORK_BLOCKED_CODE = 'NETWORK_ACCESS_BLOCKED';
export const NETWORK_BLOCKED_MESSAGE =
  'Access is limited to the office network. Please connect to the office internet, or ask your Admin for work from home access.';

/** A range wider than this holds far more than one office, so it is almost always a typing mistake. */
const MIN_PREFIX = { 4: 16, 6: 32 } as const;

/** Addresses that exist only inside a building or a computer. The server never sees them from outside. */
const PRIVATE = new BlockList();
for (const [net, prefix] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.168.0.0', 16]] as const) {
  PRIVATE.addSubnet(net, prefix, 'ipv4');
}
for (const [net, prefix] of [['::', 127], ['fc00::', 7], ['fe80::', 10]] as const) PRIVATE.addSubnet(net, prefix, 'ipv6');

const family = (ip: string) => (isIP(ip) === 6 ? 'ipv6' : 'ipv4');

/** The address in one spelling, or null when the text is not an address. */
export function normalizeIp(raw: string | null | undefined): string | null {
  let ip = (raw ?? '').trim();
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
  if (mapped) ip = mapped[1]!;
  ip = ip.replace(/%.*$/, '');
  const version = isIP(ip);
  if (version === 0) return null;
  return version === 4 ? ip : new URL(`http://[${ip}]`).hostname.slice(1, -1);
}

export function isPrivateIp(ip: string): boolean {
  return PRIVATE.check(ip, family(ip));
}

/** Checks what an Admin typed; the error is a sentence to show them. */
export function parseNetwork(raw: string): { network: string } | { error: string } {
  const text = raw.trim();
  const [address, prefixText, ...rest] = text.split('/');
  const ip = normalizeIp(address);
  if (!ip || rest.length > 0) return { error: `"${text}" is not a valid IP address. Example: 203.0.113.7` };
  if (isPrivateIp(ip)) {
    return { error: `${ip} is a private address used only inside a network. Enter the public IP address of the office internet.` };
  }
  if (prefixText === undefined) return { network: ip };

  const version = isIP(ip) as 4 | 6;
  const max = version === 4 ? 32 : 128;
  const prefix = /^\d{1,3}$/.test(prefixText) ? Number(prefixText) : NaN;
  if (!(prefix <= max)) return { error: `"${text}" is not a valid range. The number after "/" can be at most ${max}.` };
  if (prefix < MIN_PREFIX[version]) return { error: `"${text}" is too wide. Use /${MIN_PREFIX[version]} or a larger number.` };
  return { network: prefix === max ? ip : `${ip}/${prefix}` };
}

/** What to save for the address somebody is using now. An IPv6 device changes its own half often, so the /64 is used. */
export function suggestedNetwork(ip: string): string {
  if (isIP(ip) !== 6) return ip;
  const [head = '', tail] = ip.split('::');
  const left = head ? head.split(':') : [];
  const right = tail ? tail.split(':') : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill('0'), ...right];
  return `${normalizeIp(`${groups.slice(0, 4).join(':')}::`)}/64`;
}

export function isInNetworks(ip: string | null, networks: AllowedNetwork[]): boolean {
  if (!ip) return false;
  const list = new BlockList();
  for (const { network } of networks) {
    const [address = '', prefix] = network.split('/');
    if (isIP(address) === 0) continue;
    if (prefix === undefined) list.addAddress(address, family(address));
    else list.addSubnet(address, Number(prefix), family(address));
  }
  return list.check(ip, family(ip));
}

/** This many different people blocked from one address is an office line, not somebody's home. */
export const SHARED_ADDRESS_PEOPLE = 3;

/** Addresses outside the list that several different people used: most likely an office line missing from the list. */
export function findSharedAddresses(
  uses: Array<{ ip: string; empId: number; at: Date }>,
  networks: AllowedNetwork[],
): Array<{ network: string; people: number; last_at: Date }> {
  const byNetwork = new Map<string, { people: Set<number>; last: Date }>();
  for (const u of uses) {
    const ip = normalizeIp(u.ip);
    if (!ip || isPrivateIp(ip) || isInNetworks(ip, networks)) continue;
    const network = suggestedNetwork(ip);
    const row = byNetwork.get(network) ?? { people: new Set<number>(), last: u.at };
    row.people.add(u.empId);
    if (u.at > row.last) row.last = u.at;
    byNetwork.set(network, row);
  }
  return [...byNetwork]
    .filter(([, r]) => r.people.size >= SHARED_ADDRESS_PEOPLE)
    .map(([network, r]) => ({ network, people: r.people.size, last_at: r.last }))
    .sort((a, b) => b.people - a.people || b.last_at.getTime() - a.last_at.getTime());
}

export function hasRemoteAccess(until: Date | null, now: Date): boolean {
  return until !== null && new Date(until).getTime() > now.getTime();
}

/** The one rule. `ip` is null when the server cannot be sure of the address, which never counts as the office. */
export function decideNetworkAccess(
  state: NetworkAccessState,
  ip: string | null,
  now: Date,
): { allowed: boolean; reason: NetworkAccessReason } {
  if (state.mode === 'off') return { allowed: true, reason: 'off' };
  if (state.is_admin) return { allowed: true, reason: 'admin' };
  if (hasRemoteAccess(state.remote_access_until, now)) return { allowed: true, reason: 'remote' };
  if (isInNetworks(ip, state.allowed_networks)) return { allowed: true, reason: 'office' };
  return { allowed: state.mode !== 'enforce', reason: 'outside' };
}
