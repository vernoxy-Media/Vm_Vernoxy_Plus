import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { Modal } from '../common/Modal';
import { useQuotationProjects, type QuotationOwner } from '../../hooks/useQuotations';
import { useQuotationTemplatesList, useServiceOptions } from '../../hooks/useQuotationTemplates';
import { Spinner } from '@/shared/ui/Loader';

interface QuotationSetupModalProps {
  isOpen: boolean;
  onClose: () => void;
  owner: QuotationOwner | null;
  ownerLabel?: string;
}

const SELECT_CLS =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 transition focus:border-blue-500 focus:outline-hidden focus:ring-4 focus:ring-blue-500/10 disabled:bg-slate-50 disabled:text-slate-500';

export const QuotationSetupModal: React.FC<QuotationSetupModalProps> = ({
  isOpen,
  onClose,
  owner,
  ownerLabel,
}) => {
  const navigate = useNavigate();
  const [service, setService] = useState('');
  const [projectId, setProjectId] = useState<string>('');
  const [templateId, setTemplateId] = useState<string>('');

  const { data: services = [], isLoading: loadingServices } = useServiceOptions();
  const { data: templates = [], isLoading: loadingTemplates } = useQuotationTemplatesList({
    is_active: true,
  });
  const { data: projects = [], isLoading: loadingProjects } = useQuotationProjects(
    owner ?? { type: 'client', id: 0 },
    undefined,
    Boolean(isOpen && owner && owner.id > 0),
  );

  // Reset form each time modal opens
  useEffect(() => {
    if (isOpen) {
      setService('');
      setProjectId('');
      setTemplateId('');
    }
  }, [isOpen, owner?.type, owner?.id]);

  const filteredTemplates = useMemo(() => {
    const normalized = service.trim().toLowerCase();
    if (!normalized) return [];
    return templates.filter((t) => t.service_type.trim().toLowerCase() === normalized);
  }, [templates, service]);

  // Clear template selection if it no longer matches the selected service
  useEffect(() => {
    if (templateId && !filteredTemplates.some((t) => String(t.template_id) === templateId)) {
      setTemplateId('');
    }
  }, [filteredTemplates, templateId]);

  const showProjectDropdown =
    owner?.type === 'client' || (owner?.type === 'lead' && projects.length > 0);

  const canProceed = Boolean(owner && service.trim() && templateId);

  const handleProceed = (e: React.FormEvent) => {
    e.preventDefault();
    if (!owner || !canProceed) return;
    const qs = new URLSearchParams({
      service: service.trim(),
      templateId,
    });
    if (projectId) qs.set('projectId', projectId);
    const base =
      owner.type === 'lead'
        ? `/sales/leads/${owner.id}/quotations/new`
        : `/sales/clients/${owner.id}/quotations/new`;
    onClose();
    navigate(`${base}?${qs.toString()}`);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Add Quotation"
      subtitle={ownerLabel ? `Setup quotation for ${ownerLabel}` : 'Choose service, optional project, and template'}
    >
      <form onSubmit={handleProceed} className="space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
            Service <span className="text-rose-500">*</span>
          </label>
          <select
            required
            value={service}
            onChange={(e) => setService(e.target.value)}
            disabled={loadingServices}
            className={SELECT_CLS}
          >
            <option value="">
              {loadingServices ? 'Loading services...' : 'Select a service...'}
            </option>
            {services.map((s) => (
              <option key={s.code} value={s.label}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        {showProjectDropdown && (
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Project <span className="text-slate-400 font-normal">(optional)</span>
            </label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              disabled={loadingProjects || projects.length === 0}
              className={SELECT_CLS}
            >
              <option value="">
                {loadingProjects
                  ? 'Loading projects...'
                  : projects.length === 0
                  ? 'No projects linked (manual entry)'
                  : 'No project (manual entry)'}
              </option>
              {projects.map((p) => (
                <option key={p.project_id} value={p.project_id}>
                  {p.project_no} — {p.project_name}
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
            Quotation Template <span className="text-rose-500">*</span>
          </label>
          <select
            required
            value={templateId}
            onChange={(e) => setTemplateId(e.target.value)}
            disabled={!service.trim() || loadingTemplates}
            className={SELECT_CLS}
          >
            <option value="">
              {!service.trim()
                ? 'Select a service first...'
                : loadingTemplates
                ? 'Loading templates...'
                : filteredTemplates.length === 0
                ? 'No active templates for this service'
                : 'Select a template...'}
            </option>
            {filteredTemplates.map((t) => (
              <option key={t.template_id} value={t.template_id}>
                {t.name}
              </option>
            ))}
          </select>
          {service.trim() && !loadingTemplates && filteredTemplates.length === 0 && (
            <p className="mt-1.5 text-xs text-amber-700">
              No active templates found in Quotation Master for &ldquo;{service}&rdquo;.
            </p>
          )}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-slate-100 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canProceed}
            className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-200 disabled:text-slate-500 disabled:shadow-none cursor-pointer"
          >
            {loadingTemplates && <Spinner className="h-3.5 w-3.5" />}
            Proceed with Quotation
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </form>
    </Modal>
  );
};
