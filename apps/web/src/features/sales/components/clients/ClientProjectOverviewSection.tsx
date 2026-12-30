import React, { useEffect, useState } from 'react';
import { FolderKanban, AlertCircle } from 'lucide-react';
import {
  useQuotationProjects,
  type QuotationProjectOptionDto,
} from '../../hooks/useQuotations';
import { renderRichQuotationHtml } from '../../utils/quotation-print';
import { parseApiError } from '../../utils/error';
import { Spinner } from '@/shared/ui/Loader';

export const ClientProjectOverviewSection: React.FC<{ clientId: number }> = ({ clientId }) => {
  const {
    data: projects = [],
    isLoading,
    isError,
    error,
  } = useQuotationProjects(clientId, undefined, true);

  const [selectedProjectId, setSelectedProjectId] = useState<string>('');

  // Auto-select the first project if there is only one, or keep user's selection valid
  useEffect(() => {
    if (projects.length === 1 && !selectedProjectId) {
      setSelectedProjectId(String(projects[0].project_id));
    } else if (
      selectedProjectId &&
      !projects.some((p) => String(p.project_id) === selectedProjectId)
    ) {
      setSelectedProjectId('');
    }
  }, [projects, selectedProjectId]);

  const selectedProject: QuotationProjectOptionDto | undefined = projects.find(
    (p) => String(p.project_id) === selectedProjectId,
  );

  const techStack = selectedProject
    ? [
        selectedProject.tech_frontend ? `Frontend: ${selectedProject.tech_frontend}` : null,
        selectedProject.tech_backend ? `Backend: ${selectedProject.tech_backend}` : null,
        selectedProject.tech_database ? `Database: ${selectedProject.tech_database}` : null,
        selectedProject.tech_cloud ? `Cloud: ${selectedProject.tech_cloud}` : null,
      ].filter(Boolean)
    : [];

  return (
    <div className="rounded-2xl bg-white border border-slate-200/80 p-5 sm:p-6 shadow-xs space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-3 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
            <FolderKanban className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900 tracking-tight">
              Project Overview
            </h2>
            <p className="text-xs text-slate-500">
              Select a project for this client to fetch its description from Projects.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select project for client"
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            disabled={isLoading || projects.length === 0}
            className="min-w-[240px] rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2 text-xs font-semibold text-slate-700 transition focus:border-blue-500 focus:bg-white focus:outline-hidden disabled:opacity-60"
          >
            <option value="">
              {isLoading
                ? 'Loading client projects...'
                : projects.length === 0
                ? 'No projects for this client'
                : 'Select a project...'}
            </option>
            {projects.map((p) => (
              <option key={p.project_id} value={p.project_id}>
                {p.project_no} — {p.project_name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-8 text-xs text-slate-500">
          <Spinner className="mr-2 h-4 w-4 text-blue-600" />
          Loading client projects...
        </div>
      ) : isError ? (
        <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{parseApiError(error).message}</span>
        </div>
      ) : projects.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
          No projects are linked to this client yet.
        </div>
      ) : !selectedProject ? (
        <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-xs text-slate-500">
          Choose a project from the dropdown above to view its System Over View.
        </div>
      ) : (
        <div className="space-y-4 rounded-xl border border-slate-200/80 bg-slate-50/40 p-5">
          <h3 className="text-sm font-bold text-[#2f75b5]">
            Quotation For {selectedProject.project_name}
          </h3>

          <div className="space-y-1.5">
            <h4 className="text-xs font-bold text-slate-900">System Over View</h4>
            {selectedProject.description?.trim() ? (
              <div
                className="text-sm leading-relaxed text-slate-700"
                dangerouslySetInnerHTML={{
                  __html: renderRichQuotationHtml(selectedProject.description),
                }}
              />
            ) : (
              <p className="text-xs italic text-slate-500">
                No description is set on this project in the Projects module.
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <h4 className="text-xs font-bold text-slate-900">Key Highlights:</h4>
            <ul className="list-disc space-y-1 pl-5 text-xs text-slate-700">
              <li>
                Category: {selectedProject.other_category || selectedProject.category} (
                {selectedProject.project_type})
              </li>
              <li>
                Timeline: {selectedProject.start_date} to {selectedProject.deadline}
              </li>
              {techStack.length > 0 && <li>Tech Stack: {techStack.join(' | ')}</li>}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
};
