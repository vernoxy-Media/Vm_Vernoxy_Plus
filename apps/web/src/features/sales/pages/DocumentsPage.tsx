import React, { useCallback, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Download, Files, ListFilter, Search, Settings, Upload } from 'lucide-react';
import { SectionLoader } from '@/shared/ui/Loader';
import { useDebounce } from '../hooks/useDebounce';
import { useDocumentDownload, useDocumentList, useDocumentMasters } from '../hooks/useDocuments';
import { useCampaignAccess } from '../hooks/useCampaignAccess';
import { Pagination } from '../components/common/Pagination';
import { EmptyState } from '../components/common/EmptyState';
import { DocumentPanel } from '../components/documents/DocumentPanel';
import { UploadDocumentsModal } from '../components/documents/UploadDocumentsModal';
import { AvailableFor, DocumentThumb } from '../components/documents/document-ui';
import type { SalesDocument } from '../types/document.types';
import { formatBytes } from '../utils/document-file';
import { LoadError, Lozenge, Notice, cardCls, fmtDay, inputCls, labelCls, linkCls, primaryBtn, secondaryBtn, tdCls, thCls } from '../components/campaigns/campaign-ui';

const PAGE_SIZE = 20;
const NO_FILTERS = { category: '', type: '', channel: '', active: '' };
const uploadedOn = (d: SalesDocument) => fmtDay(new Date(d.current.uploaded_at).toLocaleDateString('en-CA'));

export const DocumentsPage: React.FC = () => {
  const { isAdmin } = useCampaignAccess();
  const { data: masters, isError: mastersFailed, error: mastersError, refetch: reloadMasters } = useDocumentMasters();
  const canManage = Boolean(masters?.can_manage);
  const [params, setParams] = useSearchParams();
  const openId = Number(params.get('doc')) || null;
  const [search, setSearch] = useState('');
  const [f, setF] = useState(NO_FILTERS);
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(1);
  const [uploading, setUploading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const { download, busy, problem } = useDocumentDownload();
  const q = useDebounce(search.trim(), 300);

  const { data, isLoading, isError, error, refetch } = useDocumentList({
    q: q || undefined,
    category_id: f.category ? Number(f.category) : undefined,
    file_type: f.type || undefined,
    channel: f.channel || undefined,
    is_active: f.active ? f.active === 'true' : undefined,
    page,
    limit: PAGE_SIZE,
  });
  const items = data?.items ?? [];
  const total = data?.total ?? 0;
  const used = Object.values(f).filter(Boolean).length;
  const filtered = Boolean(q) || used > 0;
  const set = (patch: Partial<typeof NO_FILTERS>) => {
    setF((x) => ({ ...x, ...patch }));
    setPage(1);
  };
  const open = (id: number) => setParams({ doc: String(id) });
  const close = useCallback(() => setParams({}, { replace: true }), [setParams]);

  const select = (id: keyof typeof NO_FILTERS, label: string, all: string, options: { value: string | number; label: string }[]) => (
    <div>
      <label className={labelCls} htmlFor={`df-${id}`}>{label}</label>
      <select id={`df-${id}`} className={inputCls} value={f[id]} onChange={(e) => set({ [id]: e.target.value })}>
        <option value="">{all}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );

  return (
    <div className="space-y-4 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-semibold text-[#172B4D] sm:text-2xl">Document Catalogue</h1>
          <p className="mt-0.5 text-sm text-[#5E6C84]">{canManage ? 'Brochures, profiles and videos your team shares with companies.' : 'Brochures, profiles and videos to share with companies.'}</p>
        </div>
        {canManage && (
          <div className="flex gap-2">
            {isAdmin && (
              <Link to="/admin/settings/document-categories" className={secondaryBtn}><Settings className="h-4 w-4" /> Categories</Link>
            )}
            <button type="button" className={primaryBtn} onClick={() => { setMessage(null); setUploading(true); }}><Upload className="h-4 w-4" /> Upload documents</button>
          </div>
        )}
      </div>
      {message && <Notice tone="ok">{message}</Notice>}
      {problem && <Notice tone="error">{problem}</Notice>}
      {mastersFailed && <LoadError error={mastersError} onRetry={() => void reloadMasters()} />}

      <section className="space-y-3" aria-label="Documents">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1 sm:max-w-xs">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#5E6C84]" />
            <input className={`${inputCls} !pl-8`} placeholder="Search name or category" aria-label="Search documents" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} />
          </div>
          <button type="button" className={secondaryBtn} aria-expanded={showFilters} aria-controls="document-filters" onClick={() => setShowFilters((o) => !o)}>
            <ListFilter className="h-4 w-4" /> Filters
            {used > 0 && <span className="rounded-full bg-[color:var(--ac-main,#0052CC)] px-1.5 text-xs font-semibold leading-5 text-white">{used}</span>}
          </button>
          {filtered && (
            <button type="button" className={`${linkCls} shrink-0 cursor-pointer text-sm max-sm:py-3`} onClick={() => { setSearch(''); set(NO_FILTERS); }}>
              Clear<span className="max-sm:sr-only"> filters</span>
            </button>
          )}
        </div>
        {showFilters && (
          <div id="document-filters" className={`${cardCls} grid grid-cols-2 gap-3 p-3 lg:grid-cols-4`}>
            {select('category', 'Category', 'All categories', (masters?.categories ?? []).map((c) => ({ value: c.id, label: c.label })))}
            {select('type', 'File type', 'All types', (masters?.file_types ?? []).map((t) => ({ value: t, label: t })))}
            {select('channel', 'Available for', 'Email or WhatsApp', ['Email', 'WhatsApp'].map((c) => ({ value: c, label: c })))}
            {canManage && select('active', 'Status', 'All', [{ value: 'true', label: 'Active' }, { value: 'false', label: 'Inactive' }])}
          </div>
        )}

        {isLoading ? (
          <SectionLoader />
        ) : isError ? (
          <LoadError error={error} onRetry={() => void refetch()} />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Files}
            title={filtered ? 'No documents match' : 'No documents yet'}
            description={filtered ? 'Try changing or clearing the filters.' : canManage ? 'Upload the brochures, profiles and videos your team shares.' : 'Your manager has not added any documents yet.'}
            actionLabel={filtered || !canManage ? undefined : 'Upload documents'}
            onAction={filtered || !canManage ? undefined : () => setUploading(true)}
          />
        ) : (
          <div className={cardCls}>
            <ul className="divide-y divide-[#EBECF0] md:hidden">
              {items.map((d) => (
                <li key={d.document_id}>
                  <button type="button" onClick={() => open(d.document_id)} className="flex w-full cursor-pointer items-start gap-3 p-3 text-left active:bg-[#F4F5F7]">
                    <DocumentThumb doc={d} />
                    <span className="min-w-0 flex-1 space-y-1">
                      <span className="flex items-start justify-between gap-2">
                        <span className="min-w-0 break-words text-sm font-semibold text-[#172B4D]">{d.name}</span>
                        {!d.is_active && <span className="shrink-0"><Lozenge status="Inactive" /></span>}
                      </span>
                      <span className="block text-xs text-[#5E6C84]">{d.category} · {d.current.file_type} · {formatBytes(d.current.file_size)}</span>
                      <span className="block"><AvailableFor value={d.available_for} /></span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full">
                <thead>
                  <tr>
                    <th className={thCls}>Document</th>
                    <th className={thCls}>Type</th>
                    <th className={thCls}>Available for</th>
                    <th className={`${thCls} hidden lg:table-cell`}>Uploaded</th>
                    {canManage && <th className={thCls}>Status</th>}
                    <th className={thCls}><span className="sr-only">Download</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EBECF0]">
                  {items.map((d) => (
                    <tr key={d.document_id} className="cursor-pointer hover:bg-[#F4F5F7]" onClick={() => open(d.document_id)}>
                      <td className={tdCls}>
                        <span className="flex items-center gap-3">
                          <DocumentThumb doc={d} />
                          <span className="min-w-0">
                            <button type="button" className={`${linkCls} cursor-pointer break-words text-left`} onClick={(e) => { e.stopPropagation(); open(d.document_id); }}>{d.name}</button>
                            <span className="block text-xs text-[#5E6C84]">{d.category}</span>
                          </span>
                        </span>
                      </td>
                      <td className={`${tdCls} whitespace-nowrap`}>{d.current.file_type} · {formatBytes(d.current.file_size)}</td>
                      <td className={tdCls}><AvailableFor value={d.available_for} /></td>
                      <td className={`${tdCls} hidden lg:table-cell`}>
                        <span className="block whitespace-nowrap">{uploadedOn(d)}</span>
                        <span className="block text-xs text-[#5E6C84]">{d.current.uploaded_by ?? '-'}</span>
                      </td>
                      {canManage && <td className={tdCls}><Lozenge status={d.is_active ? 'Active' : 'Inactive'} /></td>}
                      <td className={`${tdCls} text-right`}>
                        <button type="button" aria-label={`Download ${d.name}`} title="Download" disabled={busy} onClick={(e) => { e.stopPropagation(); void download(d); }} className="inline-flex h-9 w-9 cursor-pointer items-center justify-center rounded-[3px] text-[#42526E] hover:bg-[#DFE1E6] disabled:opacity-50">
                          <Download className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination currentPage={page} totalPages={Math.max(1, Math.ceil(total / PAGE_SIZE))} totalItems={total} pageSize={PAGE_SIZE} onPageChange={setPage} />
          </div>
        )}
      </section>

      {masters && openId !== null && <DocumentPanel key={openId} documentId={openId} masters={masters} onClose={close} />}
      {masters && uploading && <UploadDocumentsModal masters={masters} onClose={() => setUploading(false)} onDone={setMessage} />}
    </div>
  );
};
