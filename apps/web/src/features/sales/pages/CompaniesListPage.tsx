import React, { useState, useMemo, useCallback, useEffect } from 'react';
import { useNavigate, Link, useSearchParams, useLocation } from 'react-router-dom';
import { rememberCompaniesListUrl, rememberCompaniesNav } from '../utils/companies-list-url';
import { useQueryClient } from '@tanstack/react-query';
import {
  Plus,
  Upload,
  Download,
  
  
  
  Building2,
  
  AlertCircle,
  RefreshCw,
} from 'lucide-react';
import {
  useSalesCompanyControllerList,
  useSalesCompanyControllerMasters,
  useSalesCompanyControllerRemove,
  
} from '@vernoxy-pulse/api-client';

import { CompanyCounters } from '../components/companies/CompanyCounters';
import { CompanyToolbar } from '../components/companies/CompanyToolbar';
import { CompanyFilterDrawer } from '../components/companies/CompanyFilterDrawer';
import { CompanyRow } from '../components/companies/CompanyRow';
import { ConvertToLeadModal } from '../components/companies/ConvertToLeadModal';
import { ExportModal } from '../components/export/ExportModal';
import { Pagination } from '../components/common/Pagination';
import { TableSkeleton } from '../components/common/SkeletonLoader';
import { EmptyState } from '../components/common/EmptyState';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { BackToReportsButton } from '../components/common/BackToReportsButton';

import { useDebounce } from '../hooks/useDebounce';
import { useSalesRights } from '../hooks/useSalesRights';
import type { BlockerItem } from '../components/common/ConfirmDialog';
import { parseApiError } from '../utils/error';
import type {
  SalesCompanyListResponse,
  SalesCompanyListItem,
  SalesCompanyLeadFilter,
  SalesCompanyControllerListParams,
  SalesMastersResponse,
} from '../types/sales.types';
import { usePersistentState } from '../hooks/usePersistentState';

const SORT_OPTIONS = ['created_at-desc', 'created_at-asc', 'name-asc', 'name-desc', 'city-asc', 'city-desc'];
const LEAD_FILTERS: SalesCompanyLeadFilter[] = ['all', 'not_a_lead', 'open', 'client', 'lost'];

export interface CompaniesListPageProps {
  /** Start on this filter (the Clients menu opens the list on "client"). */
  initialLead?: SalesCompanyLeadFilter;
  title?: string;
  subtitle?: string;
}

export const CompaniesListPage: React.FC<CompaniesListPageProps> = ({
  initialLead = 'all',
  title = 'Company Database',
  subtitle = 'Target companies, their profiles, and the ones ready to become leads.',
}) => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { canImport, canExport } = useSalesRights();

  // Page, tab, search and sort live in the URL (?page=3&lead=open&q=acme&sort=name-asc),
  // so a refresh or coming Back from a company keeps the person where they were.
  const [searchParams, setSearchParams] = useSearchParams();
  const updateUrl = useCallback(
    (changes: Record<string, string | number | undefined>) => {
      // One call per handler: two setSearchParams calls in the same tick would drop the first.
      setSearchParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          Object.entries(changes).forEach(([key, value]) => {
            if (value === undefined || value === '') next.delete(key);
            else next.set(key, String(value));
          });
          return next;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  // Back from a company returns to this exact page (see CompanyDetailPage)
  const location = useLocation();
  useEffect(() => {
    // Exact match: the list also shows behind the Add Company drawer (/sales/companies/new)
    if (location.pathname === '/sales/companies') rememberCompaniesListUrl(location.pathname + location.search);
  }, [location.pathname, location.search]);

  // Search and debounce
  const [searchInput, setSearchInput] = useState(() => searchParams.get('q') ?? '');
  const debouncedSearch = useDebounce(searchInput, 300);
  const urlSearch = searchParams.get('q') ?? '';
  useEffect(() => {
    // A new search starts again from page 1
    if (debouncedSearch.trim() !== urlSearch) updateUrl({ q: debouncedSearch.trim() || undefined, page: undefined });
  }, [debouncedSearch, urlSearch, updateUrl]);

  // Pagination & Sort
  const page = Math.max(1, Math.floor(Number(searchParams.get('page'))) || 1);
  const setPage = (newPage: number) => updateUrl({ page: newPage > 1 ? newPage : undefined });
  const pageSize = 10;
  const sortParam = searchParams.get('sort') ?? '';
  const [sortBy, sortOrder] = (
    SORT_OPTIONS.includes(sortParam) ? sortParam.split('-') : ['created_at', 'desc']
  ) as ['name' | 'created_at' | 'city', 'asc' | 'desc'];

  // Lead status filter (from counters or drawer)
  const leadParam = searchParams.get('lead') as SalesCompanyLeadFilter | null;
  const leadStatusFilter: SalesCompanyLeadFilter =
    leadParam && LEAD_FILTERS.includes(leadParam) ? leadParam : initialLead;
  // The page's own starting tab is left out of the URL to keep it short
  const leadUrlValue = (lead: SalesCompanyLeadFilter) => (lead === initialLead ? undefined : lead);

  // Filter drawer state
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [filters, setFilters] = usePersistentState<SalesCompanyControllerListParams>(`companies:${initialLead}:filters`, {});

  // "Created by" quick filter: the people who have added companies
  const { data: mastersRaw } = useSalesCompanyControllerMasters();
  const creators =
    ((mastersRaw as unknown as { data?: SalesMastersResponse })?.data ?? (mastersRaw as unknown as SalesMastersResponse | undefined))
      ?.created_by_users ?? [];

  // Selection for bulk export
  const [selectedIds, setSelectedIds] = useState<number[]>([]);

  // Table or cards (remembered); the card grid is used on every screen size when chosen
  const [view, setView] = usePersistentState<'table' | 'cards'>('companies:view', 'table');

  // Modals state
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [convertToLeadTarget, setConvertToLeadTarget] = useState<SalesCompanyListItem | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SalesCompanyListItem | null>(null);
  const [deleteErrorMessage, setDeleteErrorMessage] = useState<string | null>(null);
  const [deleteBlockers, setDeleteBlockers] = useState<BlockerItem[]>([]);

  // Construct query parameters
  const queryParams = useMemo(() => {
    const params: Record<string, unknown> = {
      ...filters,
      q: debouncedSearch.trim() || undefined,
      lead: leadStatusFilter !== 'all' ? leadStatusFilter : filters.lead,
      sort: sortBy,
      order: sortOrder,
      page,
      limit: pageSize,
    };
    // "Added on" is picked as dates: the whole of the From day up to the end of the To day, in the viewer's own time
    if (typeof params.added_from === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.added_from)) params.added_from = new Date(`${params.added_from}T00:00:00`).toISOString();
    if (typeof params.added_to === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(params.added_to)) params.added_to = new Date(`${params.added_to}T23:59:59.999`).toISOString();
    Object.keys(params).forEach((k) => {
      if (params[k] === undefined || params[k] === '' || params[k] === null) delete params[k];
    });
    return params as SalesCompanyControllerListParams;
  }, [page, pageSize, debouncedSearch, sortBy, sortOrder, leadStatusFilter, filters]);

  // Fetch list of companies
  const {
    data: rawData,
    isLoading,
    isError,
    error,
    refetch,
    isFetching,
  } = useSalesCompanyControllerList(queryParams);

  const listData: SalesCompanyListResponse = (
    (rawData as unknown as { data?: SalesCompanyListResponse })?.data ??
    (rawData as unknown as SalesCompanyListResponse) ?? {
      items: [],
      total: 0,
      page: 1,
      limit: pageSize,
      total_pages: 1,
      counters: {
        total: 0,
        not_a_lead: 0,
        open_leads: 0,
        converted_to_client: 0,
      },
    }
  );

  const companies = listData.items || [];
  const counters = listData.counters || {
    total: 0,
    not_a_lead: 0,
    open_leads: 0,
    converted_to_client: 0,
  };
  const totalItems = listData.total || 0;
  const totalPages = Math.max(1, listData.total_pages || Math.ceil(totalItems / pageSize));

  // A remembered page that no longer exists (rows were deleted) goes to the last real page
  useEffect(() => {
    if (rawData && !isFetching && page > totalPages) updateUrl({ page: totalPages > 1 ? totalPages : undefined });
  }, [rawData, isFetching, page, totalPages, updateUrl]);

  // The order seen here, so a company page can step to the previous / next company (across pages too)
  const pageIdsKey = companies.map((c) => c.company_id).join(',');
  useEffect(() => {
    if (!rawData || isFetching) return;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { page: _page, ...params } = queryParams as Record<string, unknown>;
    rememberCompaniesNav({
      params,
      ids: pageIdsKey ? pageIdsKey.split(',').map(Number) : [],
      page,
      totalPages,
      limit: pageSize,
      total: totalItems,
    });
  }, [rawData, isFetching, pageIdsKey, queryParams, page, totalPages, totalItems]);

  // Count active drawer filters
  const activeDrawerFiltersCount = useMemo(
    () =>
      Object.entries(filters).filter(
        ([key, value]) =>
          !['page', 'limit', 'sort', 'order', 'q'].includes(key) && value !== undefined && value !== '' && value !== null,
      ).length,
    [filters],
  );

  // Delete mutation
  const deleteMutation = useSalesCompanyControllerRemove({
    mutation: {
      onSuccess: () => {
        setDeleteTarget(null);
        setDeleteErrorMessage(null);
        setDeleteBlockers([]);
        queryClient.invalidateQueries({ queryKey: ['/api/v1/sales/companies'] });
      },
      onError: (err: unknown) => {
        const parsed = parseApiError(err);
        setDeleteErrorMessage(parsed.message || 'Failed to delete company');
        setDeleteBlockers(parsed.blockers || []);
      },
    },
  });

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setDeleteErrorMessage(null);
    setDeleteBlockers([]);
    await deleteMutation.mutateAsync({ id: deleteTarget.company_id });
  };

  // Toggle single row selection
  const handleToggleSelect = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  // Select/Deselect all rows on current page
  const handleToggleSelectAll = () => {
    const pageIds = companies.map((c) => c.company_id);
    const allSelected = pageIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const isAllCurrentPageSelected =
    companies.length > 0 && companies.every((c) => selectedIds.includes(c.company_id));

  return (
    <div className="space-y-4 pb-12">
      {/* Top Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <BackToReportsButton />
          <div>
            <h1 className="text-xl font-bold tracking-tight text-gray-900 sm:text-2xl">{title}</h1>
            <p className="mt-0.5 hidden text-sm text-gray-500 2xl:block">{subtitle}</p>
          </div>
        </div>

        <div className="flex w-full items-center gap-2 sm:w-auto">
          <button
            type="button"
            onClick={() => setExportModalOpen(true)}
            disabled={!canExport}
            title={!canExport ? 'You do not have permission to export' : 'Export company records'}
            aria-label="Export"
            className="inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 shadow-2xs transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 sm:px-3.5"
          >
            <Download className="h-4 w-4 text-gray-500" />
            <span className="hidden sm:inline">Export</span>
            {selectedIds.length > 0 && <span className="rounded-full bg-primary/10 px-1.5 py-0.5 text-xs font-semibold text-primary">{selectedIds.length}</span>}
          </button>

          <Link
            to="/sales/import"
            aria-disabled={!canImport}
            aria-label="Import"
            onClick={(e) => {
              if (!canImport) e.preventDefault();
            }}
            title={!canImport ? 'You do not have permission to import' : 'Import companies via Excel/CSV'}
            className={`inline-flex h-10 items-center justify-center gap-2 rounded-xl border border-gray-200 bg-white px-3 text-sm font-medium text-gray-700 shadow-2xs transition hover:bg-gray-50 sm:px-3.5 ${
              !canImport ? 'pointer-events-none cursor-not-allowed opacity-50' : ''
            }`}
          >
            <Upload className="h-4 w-4 text-gray-500" />
            <span className="hidden sm:inline">Import</span>
          </Link>

          <Link
            to="/sales/companies/new"
            className="inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-sm font-semibold text-primary-foreground shadow-sm transition hover:bg-primary/90 sm:flex-none"
          >
            <Plus className="h-4 w-4" />
            <span>Add Company</span>
          </Link>
        </div>
      </div>

      {/* Counter Cards */}
      <CompanyCounters
        counters={counters}
        selectedFilter={leadStatusFilter}
        onSelectFilter={(selected) => updateUrl({ lead: leadUrlValue(selected), page: undefined })}
      />

      <CompanyToolbar
        search={searchInput}
        onSearch={(v) => setSearchInput(v)}
        filterCount={activeDrawerFiltersCount}
        onOpenFilters={() => setIsFilterOpen(true)}
        sort={`${sortBy}-${sortOrder}`}
        onSort={(value) => updateUrl({ sort: value === 'created_at-desc' ? undefined : value, page: undefined })}
        onRefresh={() => refetch()}
        refreshing={isFetching}
        selectedCount={selectedIds.length}
        onClearSelection={() => setSelectedIds([])}
        onExportSelected={() => setExportModalOpen(true)}
        canExport={canExport}
        view={view}
        onViewChange={setView}
        createdBy={typeof filters.added_by === 'number' ? filters.added_by : undefined}
        creators={creators}
        onCreatedBy={(empId) => {
          setFilters((prev) => {
            const next = { ...prev } as SalesCompanyControllerListParams;
            if (empId) next.added_by = empId;
            else delete next.added_by;
            return next;
          });
          setPage(1);
        }}
      />

      {/* Main Content Area */}
      {isLoading ? (
        <TableSkeleton rows={10} columns={6} />
      ) : isError ? (
        <div className="bg-white rounded-xl border border-red-200 p-8 text-center shadow-2xs">
          <AlertCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
          <h3 className="text-base font-semibold text-gray-900">Failed to load companies</h3>
          <p className="text-sm text-gray-500 max-w-md mx-auto mt-1 mb-4">
            {parseApiError(error).message || 'An unexpected error occurred while fetching company data.'}
          </p>
          <button
            type="button"
            onClick={() => refetch()}
            className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-lg bg-gray-900 text-white hover:bg-gray-800 transition-colors"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Try Again</span>
          </button>
        </div>
      ) : companies.length === 0 ? (
        <EmptyState
          icon={Building2}
          title={
            searchInput || activeDrawerFiltersCount > 0 || leadStatusFilter !== 'all'
              ? 'No matching companies found'
              : 'No companies yet'
          }
          description={
            searchInput || activeDrawerFiltersCount > 0 || leadStatusFilter !== 'all'
              ? 'Try adjusting your search query or clearing some active filters to find what you are looking for.'
              : 'Get started by creating your first company record or importing existing records via Excel or CSV.'
          }
          actionLabel={
            searchInput || activeDrawerFiltersCount > 0 || leadStatusFilter !== 'all'
              ? 'Reset All Filters'
              : 'Add Company'
          }
          onAction={
            searchInput || activeDrawerFiltersCount > 0 || leadStatusFilter !== 'all'
              ? () => {
                  setSearchInput('');
                  setFilters({});
                  updateUrl({ q: undefined, lead: leadUrlValue('all'), page: undefined });
                }
              : () => navigate('/sales/companies/new')
          }
          secondaryActionLabel={
            !searchInput && activeDrawerFiltersCount === 0 && leadStatusFilter === 'all' && canImport
              ? 'Import Companies'
              : undefined
          }
          onSecondaryAction={
            !searchInput && activeDrawerFiltersCount === 0 && leadStatusFilter === 'all' && canImport
              ? () => navigate('/sales/import')
              : undefined
          }
        />
      ) : (
        <div className={view === 'table' ? 'lg:overflow-hidden lg:rounded-2xl lg:border lg:border-gray-200/80 lg:bg-white lg:shadow-2xs' : ''}>
          {/* Card grid: 1 column on phones up to 4 on wide screens */}
          {view === 'cards' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {companies.map((company) => (
                <CompanyRow
                  variant="grid"
                  key={company.company_id}
                  company={company}
                  isSelected={selectedIds.includes(company.company_id)}
                  onToggleSelect={handleToggleSelect}
                  onConvertToLead={(c) => setConvertToLeadTarget(c)}
                  onDelete={(c) => {
                    setDeleteTarget(c);
                    setDeleteErrorMessage(null);
                    setDeleteBlockers([]);
                  }}
                />
              ))}
            </div>
          )}

          {/* Desktop Table View (Hidden on mobile) */}
          <div className={`${view === 'table' ? 'hidden lg:block' : 'hidden'} overflow-x-auto`}>
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="border-b border-slate-200/80 bg-slate-50/80 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  <th className="w-12 py-3 pl-5 pr-2">
                    <input
                      type="checkbox"
                      checked={isAllCurrentPageSelected}
                      onChange={handleToggleSelectAll}
                      className="h-4 w-4 cursor-pointer rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      title="Select all on this page"
                      aria-label="Select all on this page"
                    />
                  </th>
                  <th className="px-3 py-3">Company</th>
                  <th className="px-3 py-3">Location</th>
                  <th className="px-3 py-3">Industry</th>
                  <th className="px-3 py-3">Contact</th>
                  <th className="px-3 py-3 text-center">Communications</th>
                  <th className="px-3 py-3">Status</th>
                  <th className="py-3 pl-3 pr-5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {companies.map((company) => (
                  <CompanyRow
                    key={company.company_id}
                    company={company}
                    isSelected={selectedIds.includes(company.company_id)}
                    onToggleSelect={handleToggleSelect}
                    onConvertToLead={(c) => setConvertToLeadTarget(c)}
                    onDelete={(c) => {
                      setDeleteTarget(c);
                      setDeleteErrorMessage(null);
                      setDeleteBlockers([]);
                    }}
                  />
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile & Tablet Stacked Card View (Hidden on desktop) */}
          <div className={`space-y-3 lg:hidden ${view === 'cards' ? '!hidden' : ''}`}>
            {companies.map((company) => (
              <CompanyRow variant="card"
                key={company.company_id}
                company={company}
                isSelected={selectedIds.includes(company.company_id)}
                onToggleSelect={handleToggleSelect}
                onConvertToLead={(c) => setConvertToLeadTarget(c)}
                onDelete={(c) => {
                  setDeleteTarget(c);
                  setDeleteErrorMessage(null);
                  setDeleteBlockers([]);
                }}
              />
            ))}
          </div>

          {/* Pagination */}
          <div className={`px-1 py-3 ${view === 'table' ? 'lg:border-t lg:border-gray-200 lg:px-4' : 'mt-2'}`}>
            <Pagination
              currentPage={page}
              totalPages={totalPages}
              totalItems={totalItems}
              pageSize={pageSize}
              onPageChange={(newPage) => setPage(newPage)}
            />
          </div>
        </div>
      )}

      {/* Filter Drawer */}
      <CompanyFilterDrawer
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        filters={{ ...filters, lead: leadStatusFilter }}
        onApply={(newFilters) => {
          // The lead status is the page's own tab; the rest are drawer filters
          const { lead, ...rest } = newFilters;
          setFilters(rest);
          updateUrl({ lead: leadUrlValue((lead as SalesCompanyLeadFilter | undefined) ?? 'all'), page: undefined });
        }}
        onReset={() => {
          setFilters({});
          updateUrl({ lead: leadUrlValue('all'), page: undefined });
        }}
      />

      {/* Convert to Lead Modal */}
      <ConvertToLeadModal
        isOpen={Boolean(convertToLeadTarget)}
        onClose={() => setConvertToLeadTarget(null)}
        companyId={convertToLeadTarget?.company_id ?? null}
        companyName={convertToLeadTarget?.name}
        onSuccess={(leadId) => {
          setConvertToLeadTarget(null);
          queryClient.invalidateQueries({ queryKey: ['/api/v1/sales/companies'] });
          navigate(`/sales/leads/${leadId}`);
        }}
      />

      {/* Export Modal */}
      <ExportModal
        isOpen={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        type="companies"
        selectedIds={selectedIds}
        currentFilters={queryParams as Record<string, unknown>}
      />

      {/* Delete Confirmation Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => {
          if (!deleteMutation.isPending) {
            setDeleteTarget(null);
            setDeleteErrorMessage(null);
            setDeleteBlockers([]);
          }
        }}
        onConfirm={handleDeleteConfirm}
        title={`Delete "${deleteTarget?.name || 'Company'}"?`}
        message={
          deleteErrorMessage ?? 'Are you sure you want to delete this company? This action can only be completed if the company has no associated leads, client records, or communications.'
        }
        confirmLabel="Delete Company"
        cancelLabel="Cancel"
        variant="danger"
        isLoading={deleteMutation.isPending}
        blockers={deleteBlockers}
      />
    </div>
  );
};
