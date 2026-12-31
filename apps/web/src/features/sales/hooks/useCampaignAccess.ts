import { useQuery } from '@tanstack/react-query';
import { customFetch } from '@vernoxy-pulse/api-client';
import { useSalesRights } from './useSalesRights';

interface CampaignAccess {
  can_open: boolean;
  can_manage: boolean;
}

/**
 * Who may open Campaign Management, and who may create and manage campaigns there.
 * It is wider than the rest of Sales: the Admin can give the right to a Project Manager of another department.
 */
export function useCampaignAccess() {
  const { user, isAdmin, isSales, canAccessSales, isLoading: rightsLoading } = useSalesRights();
  const { data, isLoading } = useQuery<CampaignAccess>({
    queryKey: ['sales', 'campaign-access', user?.emp_id],
    queryFn: () => customFetch<CampaignAccess>('/api/v1/sales/campaign-access'),
    enabled: Boolean(user) && !isAdmin,
    staleTime: 5 * 60 * 1000,
  });

  return {
    empId: user?.emp_id,
    isAdmin,
    /** Has calling work of their own. */
    isSales,
    /** May open the rest of the Sales module, such as the company record. */
    canAccessSales,
    canOpen: isAdmin || (data ? data.can_open : canAccessSales),
    canManage: isAdmin || Boolean(data?.can_manage),
    isLoading: rightsLoading || isLoading,
  };
}
