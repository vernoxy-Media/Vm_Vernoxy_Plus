import type { AllowedNetwork, NetworkAccessMode, NetworkAccessState } from '../../domain/services/network-access.rules';

export interface NetworkAccessSettings {
  mode: NetworkAccessMode;
  allowed_networks: AllowedNetwork[];
  admin_otp_outside: boolean;
  updated_at: Date | null;
  updated_by_name: string | null;
}

export type NetworkAccessEventType = 'blocked' | 'would_block' | 'remote_granted' | 'remote_revoked' | 'settings_changed';

export interface NewNetworkAccessEvent {
  event_type: NetworkAccessEventType;
  emp_id?: number | null;
  actor_emp_id?: number | null;
  ip_address?: string | null;
  details?: Record<string, unknown>;
}

export interface NetworkAccessEvent {
  event_id: number;
  event_type: NetworkAccessEventType;
  emp_id: number | null;
  emp_name: string | null;
  actor_name: string | null;
  ip_address: string | null;
  details: Record<string, unknown>;
  created_at: Date;
}

export interface RemoteEmployee {
  emp_id: number;
  name: string;
  employee_code: string | null;
  remote_access_until: Date | null;
  is_admin: boolean;
  status: string;
}

export interface NetworkAccessRepository {
  getSettings(): Promise<NetworkAccessSettings>;
  /** The rule's input for each employee asked for, read in one query. */
  getStates(empIds: number[]): Promise<Map<number, NetworkAccessState>>;
  saveSettings(
    data: { mode: NetworkAccessMode; allowed_networks: AllowedNetwork[]; admin_otp_outside: boolean },
    actorEmpId: number,
    event: NewNetworkAccessEvent,
  ): Promise<void>;
  setRemoteAccess(empId: number, until: Date | null, actorEmpId: number, event: NewNetworkAccessEvent): Promise<void>;
  findEmployee(empId: number): Promise<RemoteEmployee | null>;
  listRemoteEmployees(now: Date): Promise<RemoteEmployee[]>;
  addEvent(event: NewNetworkAccessEvent): Promise<void>;
  /** Who was outside the office since then, and from which address. */
  listOutsideUses(since: Date): Promise<Array<{ ip: string; empId: number; at: Date }>>;
  listEvents(filter: { empId?: number; beforeId?: number; limit: number }): Promise<NetworkAccessEvent[]>;
}
