import {
  SHARED_ADDRESS_PEOPLE,
  decideNetworkAccess,
  findSharedAddresses,
  isInNetworks,
  parseNetwork,
  suggestedNetwork,
  type AllowedNetwork,
  type NetworkAccessMode,
  type NetworkAccessState,
} from '../../domain/services/network-access.rules';
import type { Clock } from '../ports/auth.ports';
import type {
  NetworkAccessEvent,
  NetworkAccessRepository,
  NetworkAccessSettings,
  RemoteEmployee,
} from '../ports/network-access.port';
import { BadRequestAuthException, NetworkBlockedAuthException, NotFoundAuthException } from '../errors/auth.errors';

/** One screen sends many requests at once: the same person from the same address is recorded once in this time. */
const RECORD_EVERY_MS = 10 * 60_000;
const MAX_REMEMBERED = 5_000;
const MAX_REMOTE_DAYS = 366;
/** Several people blocked from one address within this time means the office line changed (the backup line took over). */
const SHARED_WINDOW_MS = 30 * 60_000;
/** The Admins are told about the same address once in this time. */
const ALERT_EVERY_MS = 6 * 3_600_000;
const SUSPECT_DAYS = 7;

export interface NetworkAccessAttempt {
  empId: number;
  /** The address the server is sure of, or null. */
  ip: string | null;
  sessionId?: string;
  /** What was being opened, for the record. */
  action: string;
}

const describeNetworks = (list: AllowedNetwork[]) => list.map((n) => (n.label ? `${n.network} (${n.label})` : n.network));

export class NetworkAccessService {
  private readonly recorded = new Map<string, number>();
  /** The address each session last used. A live connection follows it, because its own address cannot be verified. */
  private readonly sessionIps = new Map<string, string | null>();
  private readonly changeListeners: Array<() => void> = [];
  private readonly blockListeners: Array<(empId: number) => void> = [];
  private readonly sharedListeners: Array<(found: { network: string; people: number }) => void> = [];
  /** Who was blocked from each unknown address lately, and when the Admins were last told about it. */
  private readonly blockedFrom = new Map<string, { people: Map<number, number>; alertedAt: number }>();

  constructor(
    private readonly repo: NetworkAccessRepository,
    private readonly clock: Clock,
    private readonly onError: (err: unknown) => void = () => undefined,
  ) {}

  /** Called after an Admin changed the settings or somebody's access. */
  onChange(listener: () => void) {
    this.changeListeners.push(listener);
  }

  onBlocked(listener: (empId: number) => void) {
    this.blockListeners.push(listener);
  }

  /** Several people were blocked from one address: an office line is most likely missing from the list. */
  onSharedAddressBlocked(listener: (found: { network: string; people: number }) => void) {
    this.sharedListeners.push(listener);
  }

  /** Throws when this person may not use the app from here. `state` saves a query when the caller already has it. */
  async assertAllowed(attempt: NetworkAccessAttempt, state?: NetworkAccessState): Promise<void> {
    const current = state ?? (await this.repo.getStates([attempt.empId])).get(attempt.empId);
    if (!current || current.mode === 'off') return;

    if (attempt.sessionId) this.remember(this.sessionIps, attempt.sessionId, attempt.ip);
    const { allowed, reason } = decideNetworkAccess(current, attempt.ip, this.clock.now());
    if (reason !== 'outside') return;

    await this.recordOutside(attempt, allowed);
    if (allowed) return;
    this.noticeSharedAddress(attempt);
    this.blockListeners.forEach((l) => l(attempt.empId));
    throw new NetworkBlockedAuthException();
  }

  /** Which of these live connections must be closed now. */
  async findBlockedConnections(connections: Array<{ id: string; empId: number; sessionId: string }>): Promise<Set<string>> {
    const blocked = new Set<string>();
    if (connections.length === 0) return blocked;
    const states = await this.repo.getStates([...new Set(connections.map((c) => c.empId))]);
    const now = this.clock.now();
    for (const c of connections) {
      const state = states.get(c.empId);
      if (!state) continue;
      // After a restart the address is not known yet. The connection was opened with a token that only a checked
      // request can get, so it stays until the next request tells.
      if (!this.sessionIps.has(c.sessionId)) continue;
      if (!decideNetworkAccess(state, this.sessionIps.get(c.sessionId) ?? null, now).allowed) blocked.add(c.id);
    }
    return blocked;
  }

  async isEnforced(): Promise<boolean> {
    return (await this.repo.getSettings()).mode === 'enforce';
  }

  /** An Admin may sign in from anywhere, so outside the office the password alone can be made not enough. */
  async needsAdminCode(isAdmin: boolean, ip: string | null): Promise<boolean> {
    if (!isAdmin) return false;
    const settings = await this.repo.getSettings();
    return settings.admin_otp_outside && !isInNetworks(ip, settings.allowed_networks);
  }

  getSettings(): Promise<NetworkAccessSettings> {
    return this.repo.getSettings();
  }

  /** Addresses several people used lately that are not in the list, for a warning on the settings page. */
  async listSuspectedOffices(settings: NetworkAccessSettings) {
    if (settings.mode === 'off') return [];
    const since = new Date(this.clock.now().getTime() - SUSPECT_DAYS * 86_400_000);
    return findSharedAddresses(await this.repo.listOutsideUses(since), settings.allowed_networks);
  }

  async updateSettings(
    input: { mode: NetworkAccessMode; allowed_networks: AllowedNetwork[]; admin_otp_outside: boolean },
    actor: { empId: number; ip: string | null; ipVerified: boolean },
  ): Promise<NetworkAccessSettings> {
    const networks: AllowedNetwork[] = [];
    for (const item of input.allowed_networks) {
      const parsed = parseNetwork(item.network);
      if ('error' in parsed) throw new BadRequestAuthException(parsed.error);
      if (networks.some((n) => n.network === parsed.network)) {
        throw new BadRequestAuthException(`${parsed.network} is in the list twice.`);
      }
      networks.push({ network: parsed.network, label: item.label.trim() });
    }

    // Without these two everybody would count as outside, the office included
    if (input.mode === 'enforce' || input.admin_otp_outside) {
      const what = input.mode === 'enforce' ? 'blocking' : 'the email code for Admins';
      if (networks.length === 0) {
        throw new BadRequestAuthException(`Add at least one office IP address before you turn on ${what}.`);
      }
      if (!actor.ipVerified) {
        throw new BadRequestAuthException(
          `The server cannot confirm visitor IP addresses yet, so you cannot turn on ${what}. Set WEB_PROXY_SECRET on the web and API servers first.`,
        );
      }
    }

    const before = await this.repo.getSettings();
    const changes: Record<string, unknown> = {};
    if (before.mode !== input.mode) changes.mode = { from: before.mode, to: input.mode };
    if (before.admin_otp_outside !== input.admin_otp_outside) changes.admin_otp_outside = { from: before.admin_otp_outside, to: input.admin_otp_outside };
    const was = describeNetworks(before.allowed_networks);
    const is = describeNetworks(networks);
    if (was.join('\n') !== is.join('\n')) changes.allowed_networks = { from: was, to: is };
    if (Object.keys(changes).length === 0) return before;

    await this.repo.saveSettings({ ...input, allowed_networks: networks }, actor.empId, {
      event_type: 'settings_changed',
      actor_emp_id: actor.empId,
      ip_address: actor.ip,
      details: changes,
    });
    this.notifyChange();
    return this.repo.getSettings();
  }

  async getRemoteAccess(empId: number): Promise<RemoteEmployee> {
    const employee = await this.repo.findEmployee(empId);
    if (!employee) throw new NotFoundAuthException('Employee not found.');
    return employee;
  }

  async grantRemoteAccess(empId: number, until: Date, reason: string, actor: { empId: number; ip: string | null }): Promise<RemoteEmployee> {
    const employee = await this.getRemoteAccess(empId);
    if (employee.is_admin) throw new BadRequestAuthException('Admins can already use the app from anywhere.');
    if (employee.status !== 'Active') throw new BadRequestAuthException('This employee is not active.');
    const now = this.clock.now().getTime();
    if (!(until.getTime() > now)) throw new BadRequestAuthException('Choose an end date and time in the future.');
    if (until.getTime() > now + MAX_REMOTE_DAYS * 86_400_000) throw new BadRequestAuthException('Access can be given for one year at most.');

    await this.repo.setRemoteAccess(empId, until, actor.empId, {
      event_type: 'remote_granted',
      emp_id: empId,
      actor_emp_id: actor.empId,
      ip_address: actor.ip,
      details: { until: until.toISOString(), reason: reason.trim() },
    });
    this.notifyChange();
    return this.getRemoteAccess(empId);
  }

  async revokeRemoteAccess(empId: number, actor: { empId: number; ip: string | null }): Promise<RemoteEmployee> {
    const employee = await this.getRemoteAccess(empId);
    if (employee.remote_access_until === null) return employee;
    await this.repo.setRemoteAccess(empId, null, actor.empId, {
      event_type: 'remote_revoked',
      emp_id: empId,
      actor_emp_id: actor.empId,
      ip_address: actor.ip,
    });
    this.notifyChange();
    return this.getRemoteAccess(empId);
  }

  listRemoteEmployees(): Promise<RemoteEmployee[]> {
    return this.repo.listRemoteEmployees(this.clock.now());
  }

  listEvents(filter: { empId?: number; beforeId?: number; limit: number }): Promise<NetworkAccessEvent[]> {
    return this.repo.listEvents(filter);
  }

  private notifyChange() {
    this.recorded.clear();
    this.blockedFrom.clear();
    this.changeListeners.forEach((l) => l());
  }

  private noticeSharedAddress(attempt: NetworkAccessAttempt) {
    if (!attempt.ip) return;
    const network = suggestedNetwork(attempt.ip);
    const now = this.clock.now().getTime();
    const seen = this.blockedFrom.get(network) ?? { people: new Map<number, number>(), alertedAt: -Infinity };
    seen.people.set(attempt.empId, now);
    for (const [empId, at] of seen.people) if (now - at > SHARED_WINDOW_MS) seen.people.delete(empId);
    this.remember(this.blockedFrom, network, seen);
    if (seen.people.size < SHARED_ADDRESS_PEOPLE || now - seen.alertedAt < ALERT_EVERY_MS) return;
    seen.alertedAt = now;
    this.sharedListeners.forEach((l) => l({ network, people: seen.people.size }));
  }

  private async recordOutside(attempt: NetworkAccessAttempt, allowed: boolean): Promise<void> {
    const type = allowed ? 'would_block' : 'blocked';
    const key = `${attempt.empId}|${attempt.ip ?? ''}|${type}`;
    const now = this.clock.now().getTime();
    if (now - (this.recorded.get(key) ?? -Infinity) < RECORD_EVERY_MS) return;
    this.remember(this.recorded, key, now);
    try {
      await this.repo.addEvent({ event_type: type, emp_id: attempt.empId, ip_address: attempt.ip, details: { action: attempt.action } });
    } catch (err) {
      // The record is a help for the Admin; losing one line must not change who gets in
      this.onError(err);
    }
  }

  /** Newest last, so the oldest is the one dropped when the map is full. */
  private remember<K, V>(map: Map<K, V>, key: K, value: V) {
    map.delete(key);
    map.set(key, value);
    if (map.size > MAX_REMEMBERED) map.delete(map.keys().next().value as K);
  }
}
