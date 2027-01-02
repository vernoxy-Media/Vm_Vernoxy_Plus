import { Inject, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import type { NetworkAccessState } from '../../domain/services/network-access.rules';
import type {
  NetworkAccessEvent,
  NetworkAccessRepository,
  NetworkAccessSettings,
  NewNetworkAccessEvent,
  RemoteEmployee,
} from '../../application/ports/network-access.port';

const OFF: NetworkAccessSettings = { mode: 'off', allowed_networks: [], admin_otp_outside: false, updated_at: null, updated_by_name: null };

@Injectable()
export class PrismaNetworkAccessRepository implements NetworkAccessRepository {
  constructor(@Inject(PrismaService) private readonly prisma: PrismaService) {}

  async getSettings(): Promise<NetworkAccessSettings> {
    const rows = await this.prisma.$queryRaw<NetworkAccessSettings[]>`
      SELECT s.mode, s.allowed_networks, s.admin_otp_outside, s.updated_at, e.name AS updated_by_name
      FROM network_access_settings s LEFT JOIN employees e ON e.emp_id = s.updated_by
      WHERE s.settings_id = 1`;
    return rows[0] ?? OFF;
  }

  async getStates(empIds: number[]): Promise<Map<number, NetworkAccessState>> {
    if (empIds.length === 0) return new Map();
    const rows = await this.prisma.$queryRaw<Array<NetworkAccessState & { emp_id: number }>>`
      SELECT e.emp_id, e.remote_access_until, COALESCE(r.is_admin, false) AS is_admin,
             COALESCE(s.mode, 'off') AS mode, COALESCE(s.allowed_networks, '[]'::jsonb) AS allowed_networks
      FROM employees e
      LEFT JOIN roles r ON r.role_id = e.role_id
      LEFT JOIN network_access_settings s ON s.settings_id = 1
      WHERE e.emp_id IN (${Prisma.join(empIds)})`;
    return new Map(rows.map(({ emp_id, ...state }) => [emp_id, state]));
  }

  async saveSettings(data: Parameters<NetworkAccessRepository['saveSettings']>[0], actorEmpId: number, event: NewNetworkAccessEvent): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.$executeRaw`
        INSERT INTO network_access_settings (settings_id, mode, allowed_networks, admin_otp_outside, updated_at, updated_by)
        VALUES (1, ${data.mode}, ${JSON.stringify(data.allowed_networks)}::jsonb, ${data.admin_otp_outside}, clock_timestamp(), ${actorEmpId})
        ON CONFLICT (settings_id) DO UPDATE SET mode = EXCLUDED.mode, allowed_networks = EXCLUDED.allowed_networks,
          admin_otp_outside = EXCLUDED.admin_otp_outside, updated_at = EXCLUDED.updated_at, updated_by = EXCLUDED.updated_by`,
      this.insertEvent(event),
    ]);
  }

  async setRemoteAccess(empId: number, until: Date | null, actorEmpId: number, event: NewNetworkAccessEvent): Promise<void> {
    await this.prisma.$transaction([
      this.prisma.$executeRaw`
        UPDATE employees SET remote_access_until = ${until}, updated_by = ${actorEmpId}, updated_at = clock_timestamp()
        WHERE emp_id = ${empId} AND deleted_at IS NULL`,
      this.insertEvent(event),
    ]);
  }

  async findEmployee(empId: number): Promise<RemoteEmployee | null> {
    const rows = await this.prisma.$queryRaw<RemoteEmployee[]>`
      SELECT e.emp_id, e.name, e.employee_code, e.remote_access_until, e.status::text AS status, COALESCE(r.is_admin, false) AS is_admin
      FROM employees e LEFT JOIN roles r ON r.role_id = e.role_id
      WHERE e.emp_id = ${empId} AND e.deleted_at IS NULL`;
    return rows[0] ?? null;
  }

  async listRemoteEmployees(now: Date): Promise<RemoteEmployee[]> {
    return this.prisma.$queryRaw<RemoteEmployee[]>`
      SELECT e.emp_id, e.name, e.employee_code, e.remote_access_until, e.status::text AS status, COALESCE(r.is_admin, false) AS is_admin
      FROM employees e LEFT JOIN roles r ON r.role_id = e.role_id
      WHERE e.remote_access_until > ${now} AND e.deleted_at IS NULL AND e.status = 'Active'
      ORDER BY e.remote_access_until, e.emp_id`;
  }

  async addEvent(event: NewNetworkAccessEvent): Promise<void> {
    await this.insertEvent(event);
  }

  async listOutsideUses(since: Date): Promise<Array<{ ip: string; empId: number; at: Date }>> {
    return this.prisma.$queryRaw<Array<{ ip: string; empId: number; at: Date }>>`
      SELECT ip_address AS ip, emp_id AS "empId", max(created_at) AS at
      FROM network_access_events
      WHERE event_type IN ('blocked', 'would_block') AND created_at >= ${since} AND ip_address IS NOT NULL AND emp_id IS NOT NULL
      GROUP BY ip_address, emp_id`;
  }

  async listEvents(filter: { empId?: number; beforeId?: number; limit: number }): Promise<NetworkAccessEvent[]> {
    const rows = await this.prisma.$queryRaw<Array<Omit<NetworkAccessEvent, 'event_id'> & { event_id: bigint }>>`
      SELECT v.event_id, v.event_type, v.emp_id, e.name AS emp_name, a.name AS actor_name, v.ip_address, v.details, v.created_at
      FROM network_access_events v
      LEFT JOIN employees e ON e.emp_id = v.emp_id
      LEFT JOIN employees a ON a.emp_id = v.actor_emp_id
      WHERE (${filter.empId ?? null}::int IS NULL OR v.emp_id = ${filter.empId ?? null}::int)
        AND (${filter.beforeId ?? null}::bigint IS NULL OR v.event_id < ${filter.beforeId ?? null}::bigint)
      ORDER BY v.event_id DESC LIMIT ${filter.limit}`;
    return rows.map((r) => ({ ...r, event_id: Number(r.event_id) }));
  }

  private insertEvent(event: NewNetworkAccessEvent) {
    return this.prisma.$executeRaw`
      INSERT INTO network_access_events (event_type, emp_id, actor_emp_id, ip_address, details)
      VALUES (${event.event_type}, ${event.emp_id ?? null}, ${event.actor_emp_id ?? null}, ${event.ip_address ?? null}, ${JSON.stringify(event.details ?? {})}::jsonb)`;
  }
}
