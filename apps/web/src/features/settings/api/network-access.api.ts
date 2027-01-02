import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { customFetch } from '@vernoxy-pulse/api-client';

export type NetworkAccessMode = 'off' | 'monitor' | 'enforce';

export interface AllowedNetwork {
  network: string;
  label: string;
}

export interface NetworkAccessSettings {
  mode: NetworkAccessMode;
  allowed_networks: AllowedNetwork[];
  admin_otp_outside: boolean;
  updated_at: string | null;
  updated_by_name: string | null;
  /** The address the server sees for you, or null when it cannot be sure of it. */
  your_ip: string | null;
  your_network: string | null;
  your_ip_allowed: boolean;
  ip_verified: boolean;
  /** Addresses outside the list that several people used lately: most likely an office line that is missing. */
  suspected_offices?: Array<{ network: string; people: number; last_at: string }>;
}

export interface RemoteEmployee {
  emp_id: number;
  name: string;
  employee_code: string | null;
  remote_access_until: string | null;
  is_admin: boolean;
}

export interface NetworkAccessEvent {
  event_id: number;
  event_type: 'blocked' | 'would_block' | 'remote_granted' | 'remote_revoked' | 'settings_changed';
  emp_id: number | null;
  emp_name: string | null;
  actor_name: string | null;
  ip_address: string | null;
  details: Record<string, unknown>;
  created_at: string;
}

const BASE = '/api/v1/admin/network-access';
const KEY = 'network-access';

export const useNetworkAccessSettings = () =>
  useQuery({ queryKey: [KEY, 'settings'], queryFn: () => customFetch<NetworkAccessSettings>(`${BASE}/settings`), staleTime: 0 });

export const useRemoteEmployees = () =>
  useQuery({
    queryKey: [KEY, 'remote-employees'],
    queryFn: () => customFetch<{ items: RemoteEmployee[] }>(`${BASE}/remote-employees`),
    staleTime: 0,
  });

export const useRemoteAccess = (empId: number) =>
  useQuery({ queryKey: [KEY, 'employee', empId], queryFn: () => customFetch<RemoteEmployee>(`${BASE}/employees/${empId}`), staleTime: 0 });

export const useNetworkAccessEvents = () =>
  useInfiniteQuery({
    queryKey: [KEY, 'events'],
    initialPageParam: 0,
    queryFn: ({ pageParam }) =>
      customFetch<{ items: NetworkAccessEvent[]; has_more: boolean }>(`${BASE}/events?limit=20${pageParam ? `&before=${pageParam}` : ''}`),
    getNextPageParam: (last) => (last.has_more ? last.items[last.items.length - 1]?.event_id : undefined),
    staleTime: 0,
  });

/** Every change also adds a line to the activity list, so all of it is read again. */
function useNetworkAccessMutation<T>(run: (input: T) => Promise<unknown>) {
  const queryClient = useQueryClient();
  return useMutation({ mutationFn: run, onSuccess: () => queryClient.invalidateQueries({ queryKey: [KEY] }) });
}

export const useUpdateNetworkAccess = () =>
  useNetworkAccessMutation((input: Pick<NetworkAccessSettings, 'mode' | 'allowed_networks' | 'admin_otp_outside'>) =>
    customFetch(`${BASE}/settings`, { method: 'PUT', body: JSON.stringify(input) }),
  );

export const useGrantRemoteAccess = () =>
  useNetworkAccessMutation(({ empId, ...body }: { empId: number; until: string; reason: string }) =>
    customFetch(`${BASE}/employees/${empId}`, { method: 'PUT', body: JSON.stringify(body) }),
  );

export const useRevokeRemoteAccess = () =>
  useNetworkAccessMutation((empId: number) => customFetch(`${BASE}/employees/${empId}`, { method: 'DELETE' }));
