import React, { useState, useMemo } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useSalesImportExportControllerListRights,
  useSalesImportExportControllerSetRights,
  getSalesImportExportControllerListRightsQueryKey,
} from '@vernoxy-pulse/api-client';
import { TableSkeleton } from '../components/common/SkeletonLoader';
import { EmptyState } from '../components/common/EmptyState';
import { Pagination } from '../components/common/Pagination';
import { getInitials, getAvatarColor } from '../utils/formatters';
import { parseApiError } from '../utils/error';
import type { SalesUserRightsItem } from '../types/sales.types';
import {
  ShieldCheck,
  Search,
  UploadCloud,
  DownloadCloud,
  Megaphone,
  Users,
  Info,
  Shield,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react';

type Right = 'can_import' | 'can_export' | 'can_manage_campaigns';

const RIGHTS: { field: Right; column: string; name: string; hint: string; icon: typeof Users }[] = [
  { field: 'can_import', column: 'Can Import', name: 'import', hint: 'Add companies from an Excel file', icon: UploadCloud },
  { field: 'can_export', column: 'Can Export', name: 'export', hint: 'Download companies and reports', icon: DownloadCloud },
  { field: 'can_manage_campaigns', column: 'Can Manage Campaigns', name: 'campaign', hint: 'Create campaigns, assign companies and see the team report', icon: Megaphone },
];

const RoleBadge: React.FC<{ user: SalesUserRightsItem }> = ({ user }) =>
  user.is_admin ? (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-indigo-200/70 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
      <Shield className="h-3 w-3 text-indigo-600" />
      Admin
    </span>
  ) : (
    <span className="inline-flex shrink-0 items-center rounded-full border border-slate-200/60 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700">
      {user.is_project_manager ? 'Project Manager' : user.is_sales ? 'Sales Rep' : 'Other department'}
    </span>
  );

/** The switch of one right, "Always Enabled" for an Admin, and nothing to switch where the right cannot apply. */
const RightCell: React.FC<{ user: SalesUserRightsItem; right: (typeof RIGHTS)[number]; busy: boolean; onToggle: () => void }> = ({ user, right, busy, onToggle }) => {
  if (user.is_admin) {
    return (
      <span className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-500" title="Admins always have this right">
        <ShieldCheck className="h-3.5 w-3.5 text-indigo-500" />
        Always Enabled
      </span>
    );
  }
  // Import and Export work on the Company Database, which only the Sales team can open
  if (!user.is_sales && right.field !== 'can_manage_campaigns') return <span className="text-xs text-slate-500">Sales team only</span>;
  return (
    <label className="relative inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center" aria-label={`Toggle ${right.name} rights for ${user.name}`}>
      <input type="checkbox" checked={user[right.field]} disabled={busy} onChange={onToggle} className="peer sr-only" />
      <div className="peer h-6 w-11 rounded-full bg-slate-200 after:absolute after:left-[4px] after:top-[14px] after:h-5 after:w-5 after:rounded-full after:border after:border-slate-300 after:bg-white after:transition-all after:content-[''] peer-checked:bg-blue-600 peer-checked:after:translate-x-full peer-checked:after:border-white peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500 peer-disabled:opacity-50" />
    </label>
  );
};

export const RightsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const [activeMutations, setActiveMutations] = useState<Record<number, boolean>>({});
  const [feedbackMessage, setFeedbackMessage] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const {
    data: rightsResponse,
    isLoading,
    isError,
    error,
    refetch,
  } = useSalesImportExportControllerListRights({
    query: {
      staleTime: 1000 * 60 * 2,
    },
  });

  const parsedUsers = useMemo<SalesUserRightsItem[]>(() => {
    const raw = (rightsResponse as unknown as { data?: SalesUserRightsItem[] })?.data ?? rightsResponse;
    if (Array.isArray(raw)) {
      return raw as SalesUserRightsItem[];
    }
    return [];
  }, [rightsResponse]);

  const setRightsMutation = useSalesImportExportControllerSetRights();

  // Filter users by search query
  const filteredUsers = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return parsedUsers;
    return parsedUsers.filter((u) => {
      const nameMatch = u.name.toLowerCase().includes(query);
      const idMatch = (u.employee_code ?? '').toLowerCase().includes(query);
      return nameMatch || idMatch;
    });
  }, [parsedUsers, searchQuery]);

  // Pages of 10; a search or fewer people never leaves you on a page that no longer exists.
  const totalPages = Math.max(1, Math.ceil(filteredUsers.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedUsers = filteredUsers.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  // Summary counts
  const stats = useMemo(() => {
    const total = parsedUsers.length;
    const canImportCount = parsedUsers.filter((u) => u.is_admin || u.can_import).length;
    const canExportCount = parsedUsers.filter((u) => u.is_admin || u.can_export).length;
    const campaignCount = parsedUsers.filter((u) => u.is_admin || u.can_manage_campaigns).length;
    return { total, canImportCount, canExportCount, campaignCount };
  }, [parsedUsers]);

  const handleToggle = async (
    user: SalesUserRightsItem,
    field: Right,
  ) => {
    if (user.is_admin) return; // Admins cannot have their rights revoked

    const empId = user.emp_id;
    const nextVal = !user[field];
    // Only what was switched; the server keeps the other rights
    const updatePayload = { [field]: nextVal };

    setActiveMutations((prev) => ({ ...prev, [empId]: true }));
    setFeedbackMessage(null);

    // Snapshot previous query data for optimistic rollback
    const queryKey = getSalesImportExportControllerListRightsQueryKey();
    const previousData = queryClient.getQueryData(queryKey);

    // Optimistic cache update
    queryClient.setQueryData(queryKey, (old: unknown) => {
      const list = (old as unknown as { data?: SalesUserRightsItem[] })?.data ?? old;
      if (!Array.isArray(list)) return old;
      return list.map((item: SalesUserRightsItem) => {
        if (item.emp_id === empId) {
          return {
            ...item,
            [field]: nextVal,
          };
        }
        return item;
      });
    });

    try {
      await setRightsMutation.mutateAsync({
        empId,
        data: updatePayload,
      });

      setFeedbackMessage({
        type: 'success',
        text: `Permissions updated for ${user.name}.`,
      });

      // Clear success feedback after 3 seconds
      setTimeout(() => {
        setFeedbackMessage((prev) => (prev?.type === 'success' ? null : prev));
      }, 3000);
    } catch (err) {
      // Rollback on failure
      queryClient.setQueryData(queryKey, previousData);
      const parsed = parseApiError(err);
      setFeedbackMessage({
        type: 'error',
        text: parsed.message || `Failed to update permissions for ${user.name}.`,
      });
    } finally {
      setActiveMutations((prev) => {
        const next = { ...prev };
        delete next[empId];
        return next;
      });
    }
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header & Subtitle */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-50 text-blue-600 border border-blue-100/60 shadow-2xs">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
                Sales Permissions
              </h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Who may import, export and manage campaigns
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Top Counter Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
            <Users className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500 truncate">Total People</div>
            <div className="text-lg sm:text-2xl font-bold text-slate-900">{stats.total}</div>
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <UploadCloud className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500 truncate">Can Import</div>
            <div className="text-lg sm:text-2xl font-bold text-slate-900">{stats.canImportCount}</div>
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
            <DownloadCloud className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500 truncate">Can Export</div>
            <div className="text-lg sm:text-2xl font-bold text-slate-900">{stats.canExportCount}</div>
          </div>
        </div>

        <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/80 shadow-xs flex items-center gap-3.5">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
            <Megaphone className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-500 truncate">Can Manage Campaigns</div>
            <div className="text-lg sm:text-2xl font-bold text-slate-900">{stats.campaignCount}</div>
          </div>
        </div>
      </div>

      {/* Info Callout */}
      <div className="flex items-start gap-3 p-4 rounded-xl bg-blue-50/70 border border-blue-100 text-blue-900 text-xs sm:text-sm">
        <Info className="h-4 w-4 text-blue-600 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-blue-900">Permissions Policy Notice</p>
          <p className="text-blue-800 leading-relaxed">
            Admins always have every right. "Can Manage Campaigns" can also be given to a Project Manager
            outside Sales: they then open Campaign Management only, and see just the campaigns they manage.
          </p>
        </div>
      </div>

      {/* Feedback Toast Banner */}
      {feedbackMessage && (
        <div
          className={`flex items-center justify-between p-3.5 rounded-xl border text-sm font-medium transition-all ${
            feedbackMessage.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          }`}
        >
          <div className="flex items-center gap-2">
            {feedbackMessage.type === 'success' ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
            )}
            <span>{feedbackMessage.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedbackMessage(null)}
            className="text-xs underline hover:no-underline font-semibold cursor-pointer ml-3"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Search Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 sm:p-4 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => {
              setSearchQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search by name or employee ID..."
            className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-sm text-slate-800 placeholder-slate-400 focus:bg-white focus:outline-hidden focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
          />
        </div>
        <div className="text-xs text-slate-500 font-medium self-center sm:self-auto">
          Showing {filteredUsers.length} of {parsedUsers.length} team members
        </div>
      </div>

      {/* Table & Cards Container */}
      {isLoading ? (
        <TableSkeleton rows={6} columns={4} />
      ) : isError ? (
        <div className="p-8 text-center bg-white rounded-2xl border border-rose-200 shadow-xs">
          <AlertTriangle className="h-10 w-10 text-rose-500 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-slate-900 mb-1">Failed to load permissions</h3>
          <p className="text-sm text-slate-500 mb-4">{parseApiError(error).message}</p>
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex items-center justify-center px-4 py-2 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-700 transition-colors shadow-xs cursor-pointer"
          >
            Try Again
          </button>
        </div>
      ) : filteredUsers.length === 0 ? (
        <EmptyState
          icon={Users}
          title={searchQuery ? 'No matching team members found' : 'No sales users found'}
          description={
            searchQuery
              ? `No sales team member matched "${searchQuery}". Try a different name or ID.`
              : 'There are currently no sales team members configured in the system.'
          }
          actionLabel={searchQuery ? 'Clear search' : undefined}
          onAction={searchQuery ? () => setSearchQuery('') : undefined}
        />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
          {/* Desktop Table View */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead>
                <tr className="bg-slate-50/75 border-b border-slate-200 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  <th className="py-3.5 px-6">Name</th>
                  <th className="py-3.5 px-6">Role</th>
                  {RIGHTS.map((r) => (
                    <th key={r.field} className="px-4 py-3.5 text-center" title={r.hint}>{r.column}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {pagedUsers.map((user) => {
                  const isMutating = Boolean(activeMutations[user.emp_id]);
                  const avatarColor = getAvatarColor(user.name);
                  const initials = getInitials(user.name);

                  return (
                    <tr
                      key={user.emp_id}
                      className="hover:bg-slate-50/60 transition-colors group"
                    >
                      {/* Name & Initials */}
                      <td className="py-4 px-6">
                        <div className="flex items-center gap-3">
                          <div
                            className={`h-10 w-10 shrink-0 rounded-xl ${avatarColor} text-white font-bold flex items-center justify-center text-xs shadow-xs`}
                          >
                            {initials}
                          </div>
                          <div>
                            <div className="font-semibold text-slate-900 group-hover:text-blue-600 transition-colors">
                              {user.name}
                            </div>
                            <div className="text-xs text-slate-400 font-mono">
                              {user.employee_code ?? ''}
                            </div>
                          </div>
                        </div>
                      </td>

                      <td className="py-4 px-6"><RoleBadge user={user} /></td>
                      {RIGHTS.map((r) => (
                        <td key={r.field} className="px-4 py-4 text-center">
                          <RightCell user={user} right={r} busy={isMutating} onToggle={() => handleToggle(user, r.field)} />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Stacked Card View */}
          <div className="md:hidden divide-y divide-slate-100">
            {pagedUsers.map((user) => {
              const isMutating = Boolean(activeMutations[user.emp_id]);
              const avatarColor = getAvatarColor(user.name);
              const initials = getInitials(user.name);

              return (
                <div key={user.emp_id} className="p-4 space-y-4">
                  {/* User info */}
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-3">
                      <div
                        className={`h-10 w-10 shrink-0 rounded-xl ${avatarColor} text-white font-bold flex items-center justify-center text-xs shadow-xs`}
                      >
                        {initials}
                      </div>
                      <div>
                        <div className="font-semibold text-slate-900 text-sm">{user.name}</div>
                        <div className="text-xs text-slate-400 font-mono">{user.employee_code ?? ''}</div>
                      </div>
                    </div>
                    <RoleBadge user={user} />
                  </div>

                  {/* Mobile Switches */}
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    {RIGHTS.map((r) => (
                      <div key={r.field} className="flex min-h-[44px] items-center justify-between gap-3">
                        <span className="flex items-center gap-2 text-xs font-medium text-slate-700">
                          <r.icon className="h-4 w-4 text-slate-400" /> {r.column}
                        </span>
                        <RightCell user={user} right={r} busy={isMutating} onToggle={() => handleToggle(user, r.field)} />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>

          <Pagination currentPage={currentPage} totalPages={totalPages} totalItems={filteredUsers.length} pageSize={pageSize} onPageChange={setPage} />
        </div>
      )}
    </div>
  );
};
