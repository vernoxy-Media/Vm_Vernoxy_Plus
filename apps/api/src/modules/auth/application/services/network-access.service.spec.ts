import { NetworkAccessService } from './network-access.service';
import { NetworkBlockedAuthException } from '../errors/auth.errors';
import type { NetworkAccessState } from '../../domain/services/network-access.rules';

const OFFICE = '203.0.113.7';
const HOME = '198.51.100.20';

function setup(over: Partial<NetworkAccessState> = {}) {
  let now = new Date('2026-12-31T10:00:00Z');
  const state: NetworkAccessState = { mode: 'enforce', allowed_networks: [{ network: OFFICE, label: '' }], is_admin: false, remote_access_until: null, ...over };
  const repo = {
    addEvent: jest.fn().mockResolvedValue(undefined),
    listOutsideUses: jest.fn().mockResolvedValue([]),
    getStates: jest.fn(async (ids: number[]) => new Map(ids.map((id) => [id, state]))),
    getSettings: jest.fn(async () => ({ ...state, admin_otp_outside: false, updated_at: null, updated_by_name: null })),
    saveSettings: jest.fn().mockResolvedValue(undefined),
  };
  const service = new NetworkAccessService(repo as never, { now: () => now });
  return { state, repo, service, later: (ms: number) => void (now = new Date(now.getTime() + ms)) };
}
const attempt = (ip: string | null) => ({ empId: 1, ip, sessionId: 's1', action: 'GET /x' });
const actor = { empId: 9, ip: OFFICE, ipVerified: true };

describe('NetworkAccessService', () => {
  it('blocks outside the office and records it once in ten minutes', async () => {
    const { service, repo, later } = setup();
    for (let i = 0; i < 3; i++) await expect(service.assertAllowed(attempt(HOME))).rejects.toBeInstanceOf(NetworkBlockedAuthException);
    expect(repo.addEvent).toHaveBeenCalledTimes(1);
    later(10 * 60_000);
    await expect(service.assertAllowed(attempt(HOME))).rejects.toBeInstanceOf(NetworkBlockedAuthException);
    expect(repo.addEvent).toHaveBeenCalledTimes(2);
  });

  it('still blocks when the record cannot be written', async () => {
    const { service, repo } = setup();
    repo.addEvent.mockRejectedValue(new Error('db down'));
    await expect(service.assertAllowed(attempt(HOME))).rejects.toBeInstanceOf(NetworkBlockedAuthException);
  });

  it('only records in record-only mode', async () => {
    const { service, repo } = setup({ mode: 'monitor' });
    await service.assertAllowed(attempt(HOME));
    expect(repo.addEvent).toHaveBeenCalledWith(expect.objectContaining({ event_type: 'would_block', ip_address: HOME }));
  });

  it('closes a live connection when the session moved outside or its access ran out', async () => {
    const { service, state, later } = setup();
    const connection = [{ id: 'c1', empId: 1, sessionId: 's1' }];
    expect((await service.findBlockedConnections(connection)).size).toBe(0);
    await service.assertAllowed(attempt(OFFICE));
    expect((await service.findBlockedConnections(connection)).size).toBe(0);
    state.remote_access_until = new Date('2026-12-31T10:05:00Z');
    await service.assertAllowed(attempt(HOME));
    expect((await service.findBlockedConnections(connection)).size).toBe(0);
    later(5 * 60_000);
    expect([...(await service.findBlockedConnections(connection))]).toEqual(['c1']);
  });

  it('tells when three different people are blocked from one address, and not again for six hours', async () => {
    const { service, later } = setup();
    const heard = jest.fn();
    service.onSharedAddressBlocked(heard);
    const block = (empId: number) => service.assertAllowed({ ...attempt(HOME), empId }).catch(() => undefined);
    await block(1);
    await block(1);
    await block(2);
    expect(heard).not.toHaveBeenCalled();
    await block(3);
    expect(heard).toHaveBeenCalledWith({ network: HOME, people: 3 });
    await block(4);
    expect(heard).toHaveBeenCalledTimes(1);
    later(7 * 3_600_000);
    await block(1);
    await block(2);
    expect(heard).toHaveBeenCalledTimes(1);
    await block(3);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it('lists likely office addresses, but not while the check is off', async () => {
    const { service, repo } = setup();
    repo.listOutsideUses.mockResolvedValue([1, 2, 3].map((empId) => ({ ip: HOME, empId, at: new Date('2026-12-31T09:00:00Z') })));
    const settings = { mode: 'enforce', allowed_networks: [{ network: OFFICE, label: '' }] } as never;
    expect(await service.listSuspectedOffices(settings)).toEqual([{ network: HOME, people: 3, last_at: new Date('2026-12-31T09:00:00Z') }]);
    expect(await service.listSuspectedOffices({ mode: 'off', allowed_networks: [] } as never)).toEqual([]);
  });

  it('refuses settings that would lock out the office', async () => {
    const { service, repo } = setup({ mode: 'off' });
    const on = { mode: 'enforce' as const, allowed_networks: [{ network: OFFICE, label: '' }], admin_otp_outside: false };
    await expect(service.updateSettings({ ...on, allowed_networks: [] }, actor)).rejects.toThrow('at least one office IP');
    await expect(service.updateSettings(on, { ...actor, ip: null, ipVerified: false })).rejects.toThrow('cannot confirm');
    await expect(service.updateSettings({ ...on, mode: 'off', admin_otp_outside: true }, { ...actor, ipVerified: false })).rejects.toThrow('cannot confirm');
    await expect(service.updateSettings({ ...on, allowed_networks: [{ network: '192.168.1.18', label: '' }] }, actor)).rejects.toThrow('private address');
    expect(repo.saveSettings).not.toHaveBeenCalled();
    await service.updateSettings(on, actor);
    expect(repo.saveSettings).toHaveBeenCalledTimes(1);
  });
});
