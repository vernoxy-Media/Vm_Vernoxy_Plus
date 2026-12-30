import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { salesCompanyControllerList } from '@vernoxy-pulse/api-client';

import { companiesNav, rememberCompaniesListPage, rememberCompaniesNav, type CompaniesNav } from '../../utils/companies-list-url';
import type { SalesCompanyControllerListParams, SalesCompanyListResponse } from '../../types/sales.types';
import { Spinner } from '@/shared/ui/Loader';

/**
 * Company Details: step to the previous / next company in the order of the Company Database list
 * the person came from (same tab, filters, search and sort). At the edge of a list page it loads the
 * neighbouring page, and Back to the list then opens that page. Hidden when the company was not opened from the list.
 */
export const CompanyPrevNext: React.FC<{ companyId: number }> = ({ companyId }) => {
  const navigate = useNavigate();
  const [busy, setBusy] = useState<'prev' | 'next' | null>(null);
  const [failed, setFailed] = useState(false);
  // Read again for every company opened, since stepping across a page edge changes it
  const nav = useMemo(() => companiesNav(), [companyId]);

  if (!nav) return null;
  const idx = nav.ids.indexOf(companyId);
  if (idx === -1) return null;

  const position = (nav.page - 1) * nav.limit + idx + 1;
  const hasPrev = idx > 0 || nav.page > 1;
  const hasNext = idx < nav.ids.length - 1 || nav.page < nav.totalPages;

  const loadPage = async (page: number): Promise<CompaniesNav | null> => {
    const raw = await salesCompanyControllerList({ ...nav.params, page } as SalesCompanyControllerListParams);
    const data = (raw as unknown as { data?: SalesCompanyListResponse })?.data ?? (raw as unknown as SalesCompanyListResponse);
    const ids = (data?.items ?? []).map((c) => c.company_id);
    if (ids.length === 0) return null;
    return { ...nav, ids, page, totalPages: Math.max(1, data.total_pages || nav.totalPages), total: data.total ?? nav.total };
  };

  const step = async (dir: 'prev' | 'next') => {
    setFailed(false);
    const within = dir === 'next' ? nav.ids[idx + 1] : nav.ids[idx - 1];
    if (within !== undefined) {
      navigate(`/sales/companies/${within}`);
      return;
    }
    setBusy(dir);
    try {
      const other = await loadPage(dir === 'next' ? nav.page + 1 : nav.page - 1);
      if (!other) {
        setFailed(true);
        return;
      }
      rememberCompaniesNav(other);
      rememberCompaniesListPage(other.page);
      navigate(`/sales/companies/${dir === 'next' ? other.ids[0] : other.ids[other.ids.length - 1]}`);
    } catch {
      setFailed(true);
    } finally {
      setBusy(null);
    }
  };

  const btn =
    'inline-flex h-9 items-center gap-1 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-medium text-gray-700 shadow-2xs transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40';

  return (
    <div className="flex items-center gap-1.5" aria-label="Move between companies">
      <button type="button" className={btn} disabled={!hasPrev || busy !== null} onClick={() => step('prev')} title="Previous company in the list">
        {busy === 'prev' ? <Spinner className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        <span className="hidden sm:inline">Previous</span>
      </button>
      <span className="min-w-[4.5rem] text-center text-[11px] font-medium tabular-nums text-gray-500" title={failed ? 'Could not load the next companies. Try again.' : undefined}>
        {failed ? 'Try again' : `${position} of ${nav.total}`}
      </span>
      <button type="button" className={btn} disabled={!hasNext || busy !== null} onClick={() => step('next')} title="Next company in the list">
        <span className="hidden sm:inline">Next</span>
        {busy === 'next' ? <Spinner className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
      </button>
    </div>
  );
};
