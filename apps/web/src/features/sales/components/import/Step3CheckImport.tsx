import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Download,
  ArrowLeft,
  SkipForward,
} from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useSalesImportExportControllerCheck,
  useSalesImportExportControllerConfirm,
} from '@vernoxy-pulse/api-client';
import { downloadSalesFile } from '../../utils/download';
import { parseApiError } from '../../utils/error';
import {
  ImportDuplicatesModal,
  type FieldChoice,
  type ImportDuplicateAction,
} from './ImportDuplicatesModal';
import { ImportContactPairs } from './ImportContactPairs';
import type {
  ImportCheckResponse,
  ImportConfirmResponse,
} from '../../types/sales.types';
import { Spinner } from '@/shared/ui/Loader';

export interface Step3CheckImportProps {
  checkData: ImportCheckResponse;
  /** Columns of the file that are not part of the template: they are left out of the import. */
  ignoredColumns?: string[];
  /** The file has no Company Name column, so nothing in it can be imported. */
  missingCompanyName?: boolean;
  onBack: () => void;
  /** The file was checked again after a correction. */
  onRechecked: (data: ImportCheckResponse) => void;
  onConfirmed: (data: ImportConfirmResponse) => void;
}

export const Step3CheckImport: React.FC<Step3CheckImportProps> = ({
  checkData,
  ignoredColumns = [],
  missingCompanyName = false,
  onBack,
  onRechecked,
  onConfirmed,
}) => {
  const queryClient = useQueryClient();
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDownloadingErrors, setIsDownloadingErrors] = useState(false);
  const [duplicatesModalOpen, setDuplicatesModalOpen] = useState(
    () => !missingCompanyName && (checkData.existing?.length ?? 0) > 0,
  );

  useEffect(() => {
    setDuplicatesModalOpen(!missingCompanyName && (checkData.existing?.length ?? 0) > 0);
  }, [checkData.job_id, checkData.existing?.length, missingCompanyName]);

  const checkMutation = useSalesImportExportControllerCheck();
  const confirmMutation = useSalesImportExportControllerConfirm();

  const handleDownloadErrors = async () => {
    setIsDownloadingErrors(true);
    try {
      await downloadSalesFile(`/api/v1/sales/imports/${checkData.job_id}/error-rows`);
    } catch {
      alert('Failed to download error rows.');
    } finally {
      setIsDownloadingErrors(false);
    }
  };

  const correctRow = async (row: number, cells: Record<string, string>): Promise<boolean> => {
    setErrorMessage(null);
    try {
      const before = checkData.edits?.overrides ?? {};
      const response = await checkMutation.mutateAsync({
        jobId: checkData.job_id,
        data: { overrides: { ...before, [row]: { ...before[row], ...cells } } },
      });
      onRechecked(
        (response as unknown as { data?: ImportCheckResponse })?.data ?? (response as unknown as ImportCheckResponse),
      );
      return true;
    } catch (err: unknown) {
      setErrorMessage(parseApiError(err).message || 'The correction could not be checked. Please try again.');
      return false;
    }
  };

  const runConfirm = async (
    existingActions?: Record<string, ImportDuplicateAction>,
    fieldChoices?: Record<string, Record<string, FieldChoice>>,
  ) => {
    setErrorMessage(null);
    try {
      const hasFieldChoices = Boolean(fieldChoices && Object.keys(fieldChoices).length > 0);
      if (existingActions || hasFieldChoices) {
        await checkMutation.mutateAsync({
          jobId: checkData.job_id,
          data: {
            ...(existingActions ? { existing_actions: existingActions } : {}),
            ...(hasFieldChoices ? { field_choices: fieldChoices } : {}),
          } as never,
        });
      }
      const response = await confirmMutation.mutateAsync({
        jobId: checkData.job_id,
        data: {},
      });

      const parsed: ImportConfirmResponse =
        (response as unknown as { data?: ImportConfirmResponse })?.data ??
        (response as unknown as ImportConfirmResponse);

      await queryClient.invalidateQueries({
        predicate: (q) => {
          const k = String(q.queryKey[0] ?? '');
          return (
            k.startsWith('/api/v1/sales/companies') ||
            k.startsWith('/api/v1/sales/leads') ||
            k.startsWith('/api/v1/sales/follow-ups') ||
            k.startsWith('/api/v1/sales/clients') ||
            k.startsWith('/api/v1/sales/dashboard') ||
            k.startsWith('/api/v1/sales/history')
          );
        },
        refetchType: 'all',
      });

      setDuplicatesModalOpen(false);
      onConfirmed(parsed);
    } catch (err: unknown) {
      const parsed = parseApiError(err);
      setDuplicatesModalOpen(false);
      setErrorMessage(parsed.message || 'Import execution failed. Please verify records.');
    }
  };

  const handleExecuteImport = async () => {
    if ((checkData.existing?.length ?? 0) > 0) {
      setDuplicatesModalOpen(true);
      return;
    }
    await runConfirm();
  };

  const s = checkData.summary || {
    total: 0,
    ready: 0,
    already_in_database: 0,
    existing_with_new_data: 0,
    exact_duplicates: 0,
    with_errors: 0,
  };

  const existingWithNewCount =
    s.existing_with_new_data ?? checkData.existing?.length ?? s.already_in_database;
  const exactDuplicatesCount = s.exact_duplicates ?? 0;
  const exactDuplicateRows = (checkData.preview ?? []).filter((r) => r.status === 'skipped');

  const canImport =
    !missingCompanyName &&
    (s.ready > 0 || (existingWithNewCount > 0 && (checkData.can_edit ?? true)));

  const importButtonLabel =
    s.ready > 0 && existingWithNewCount > 0
      ? `Review & Import (${s.ready} New, ${existingWithNewCount} Existing)`
      : s.ready > 0
      ? `Import ${s.ready} New ${s.ready === 1 ? 'Company' : 'Companies'}`
      : existingWithNewCount > 0
      ? `Review ${existingWithNewCount} Existing ${existingWithNewCount === 1 ? 'Company' : 'Companies'}`
      : 'Nothing to Import';

  return (
    <div className="bg-white rounded-xl border border-gray-200/80 shadow-2xs p-6 space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-gray-100">
        <div>
          <h2 className="text-lg font-bold text-gray-900">Pre-Import Verification Summary</h2>
          <p className="text-xs text-gray-500">
            Review data hygiene results. Exact duplicates and rows with errors are skipped, so your company list stays clean.
          </p>
        </div>

        {s.with_errors > 0 && (
          <button
            type="button"
            onClick={handleDownloadErrors}
            disabled={isDownloadingErrors}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-red-200 bg-red-50 text-red-700 hover:bg-red-100 shadow-2xs transition-colors shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Error Rows</span>
          </button>
        )}
      </div>

      {errorMessage && (
        <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Import Blocked</p>
            <p className="mt-0.5">{errorMessage}</p>
          </div>
        </div>
      )}

      {missingCompanyName && (
        <div className="p-3.5 rounded-lg border border-red-200 bg-red-50 text-xs text-red-800 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">No "Company Name" column found</p>
            <p className="mt-0.5">Use the official template (download it on the first step) and keep its column names.</p>
          </div>
        </div>
      )}

      {ignoredColumns.length > 0 && (
        <div className="p-3.5 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900">
          <p className="font-semibold">These columns are not in the template, so they will be left out:</p>
          <p className="mt-0.5">{ignoredColumns.join(', ')}</p>
        </div>
      )}

      {/* 5 Summary Metric Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="p-3.5 rounded-xl border border-gray-200 bg-gray-50/50 space-y-1">
          <span className="text-2xs font-bold text-gray-500 uppercase tracking-wider">Total Rows</span>
          <p className="text-2xl font-bold text-gray-900">{s.total}</p>
        </div>

        <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-1">
          <span className="text-2xs font-bold text-emerald-800 uppercase tracking-wider">New</span>
          <p className="text-2xl font-bold text-emerald-700">{s.ready}</p>
        </div>

        <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/40 space-y-1">
          <span className="text-2xs font-bold text-amber-800 uppercase tracking-wider">Existing (New Data)</span>
          <p className="text-2xl font-bold text-amber-700">{existingWithNewCount}</p>
        </div>

        <div className="p-3.5 rounded-xl border border-gray-200 bg-gray-50 space-y-1">
          <span className="text-2xs font-bold text-gray-600 uppercase tracking-wider">Exact Duplicates</span>
          <p className="text-2xl font-bold text-gray-700">{exactDuplicatesCount}</p>
        </div>

        <div className="p-3.5 rounded-xl border border-red-200 bg-red-50/40 space-y-1 col-span-2 sm:col-span-1">
          <span className="text-2xs font-bold text-red-800 uppercase tracking-wider">With Errors</span>
          <p className="text-2xl font-bold text-red-700">{s.with_errors}</p>
        </div>
      </div>

      {/* Forecast Scope */}
      <div className="p-4 rounded-xl border border-gray-200 bg-gray-50/30 text-xs space-y-2">
        <h4 className="font-semibold text-gray-900">What will happen when you click Import:</h4>
        <ul className="list-disc pl-5 space-y-1 text-gray-600">
          <li>
            <strong>{checkData.will_create?.companies ?? s.ready}</strong> new companies will be added.
          </li>
          {checkData.will_create?.contacts ? (
            <li>
              <strong>{checkData.will_create.contacts}</strong> additional contacts / numbers will be saved.
            </li>
          ) : null}
          {checkData.will_create?.addresses ? (
            <li>
              <strong>{checkData.will_create.addresses}</strong> additional addresses will be saved.
            </li>
          ) : null}
          {checkData.will_create?.leads ? (
            <li>
              <strong>{checkData.will_create.leads}</strong> new sales leads will be automatically opened.
            </li>
          ) : null}
          {existingWithNewCount > 0 && (
            <li>
              <strong>{existingWithNewCount}</strong> existing {existingWithNewCount === 1 ? 'company carries' : 'companies carry'} new data — you will be asked whether to import it or import only new companies.
            </li>
          )}
          {exactDuplicatesCount > 0 && (
            <li>
              <strong>{exactDuplicatesCount}</strong> exact duplicate {exactDuplicatesCount === 1 ? 'row' : 'rows'} will be skipped (never imported).
            </li>
          )}
          {s.with_errors > 0 && (
            <li className="text-red-700 font-medium">
              {s.with_errors} rows with validation errors will NOT be imported.
            </li>
          )}
        </ul>
      </div>

      {!missingCompanyName && (
        <ImportContactPairs
          rows={checkData.contact_rows ?? []}
          mapping={checkData.mapping ?? {}}
          isSaving={checkMutation.isPending || confirmMutation.isPending}
          onCorrect={correctRow}
        />
      )}

      {/* Skipped Exact Duplicates List */}
      {exactDuplicateRows.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-bold text-gray-700 uppercase tracking-wider flex items-center gap-1.5">
            <SkipForward className="w-4 h-4 text-gray-500" />
            <span>Skipped Exact Duplicates ({exactDuplicatesCount})</span>
          </h4>
          <div className="rounded-xl border border-gray-200 overflow-hidden shadow-2xs">
            <div className="max-h-48 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold uppercase tracking-wider text-2xs sticky top-0">
                  <tr>
                    <th className="py-2 px-3 w-16">Row #</th>
                    <th className="py-2 px-3">Company Name</th>
                    <th className="py-2 px-3">City</th>
                    <th className="py-2 px-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 bg-white">
                  {exactDuplicateRows.map((row) => (
                    <tr key={row.row} className="hover:bg-gray-50/60">
                      <td className="py-2 px-3 font-mono font-semibold text-gray-700">{row.row}</td>
                      <td className="py-2 px-3 font-medium text-gray-900">{row.company || '—'}</td>
                      <td className="py-2 px-3 text-gray-500">{row.city || '—'}</td>
                      <td className="py-2 px-3 text-right">
                        <span className="inline-flex items-center px-2 py-0.5 rounded-full text-2xs font-semibold bg-gray-100 text-gray-700">
                          Skipped (Exact Duplicate)
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Error Breakdown Table */}
      {checkData.errors && checkData.errors.length > 0 && (
        <div className="space-y-2.5">
          <h4 className="text-xs font-bold text-red-900 uppercase tracking-wider flex items-center gap-1.5">
            <AlertCircle className="w-4 h-4 text-red-600" />
            <span>Rows Requiring Correction ({checkData.errors.length})</span>
          </h4>

          <div className="rounded-xl border border-red-200 overflow-hidden shadow-2xs">
            <div className="max-h-60 overflow-y-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-red-50 border-b border-red-200 text-red-800 font-semibold uppercase tracking-wider text-2xs sticky top-0">
                  <tr>
                    <th className="py-2.5 px-3 w-16">Row #</th>
                    <th className="py-2.5 px-3">Company Name</th>
                    <th className="py-2.5 px-3">Field</th>
                    <th className="py-2.5 px-3">Validation Problem</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-red-100 bg-white">
                  {checkData.errors.map((err, i) => (
                    <tr key={i} className="hover:bg-red-50/30">
                      <td className="py-2.5 px-3 font-mono font-semibold text-red-800">
                        {err.row}
                      </td>
                      <td className="py-2.5 px-3 font-medium text-gray-900 truncate max-w-[200px]">
                        {err.company || '—'}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-2xs text-gray-600">
                        {err.field}
                      </td>
                      <td className="py-2.5 px-3 text-red-700">{err.problem}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex items-center justify-between pt-3 border-t border-gray-100">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-sm font-medium rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 min-h-[44px]"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Upload a Different File</span>
        </button>

        <button
          type="button"
          onClick={handleExecuteImport}
          disabled={!canImport || confirmMutation.isPending || checkMutation.isPending}
          className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 shadow-md transition-all min-h-[44px]"
        >
          {(confirmMutation.isPending || checkMutation.isPending) && <Spinner className="w-4 h-4" />}
          <span>{importButtonLabel}</span>
        </button>
      </div>

      <ImportDuplicatesModal
        isOpen={duplicatesModalOpen}
        existing={checkData.existing ?? []}
        newCount={s.ready}
        exactDuplicatesCount={exactDuplicatesCount}
        errorCount={s.with_errors}
        canEdit={checkData.can_edit ?? true}
        isSubmitting={confirmMutation.isPending || checkMutation.isPending}
        onConfirm={(actions, fieldChoices) => runConfirm(actions, fieldChoices)}
        onCancel={() => setDuplicatesModalOpen(false)}
      />
    </div>
  );
};
