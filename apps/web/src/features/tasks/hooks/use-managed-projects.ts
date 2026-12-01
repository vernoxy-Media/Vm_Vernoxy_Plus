import { useQuery } from '@tanstack/react-query';
import { customFetch } from '@vernoxy-pulse/api-client';

export interface ManagedProject {
  project_id: number;
  project_no: string;
  project_name: string;
  member_ids: number[];
}

/** Projects the signed-in employee manages; empty for anyone who is not a Project Manager. */
export function useManagedProjects(empId: number | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['tasks', 'managed-projects', empId],
    queryFn: () => customFetch<ManagedProject[]>('/api/v1/my-tasks/managed-projects'),
    enabled: enabled && Boolean(empId),
  });
}
