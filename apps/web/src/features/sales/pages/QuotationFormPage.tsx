import React, { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUp,
  ArrowDown,
  Plus,
  Trash2,
  Save,
  Send,
  GitBranch,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Lock,
  FolderKanban,
  Search,
  Eye,
  Download,
} from 'lucide-react';
import {
  useSalesClientControllerGet,
  useSalesLeadControllerGet,
} from '@vernoxy-pulse/api-client';
import type { ClientDetailResponse, LeadDetailResponse } from '../types/sales.types';
import { useDebounce } from '../hooks/useDebounce';
import {
  useQuotation,
  useQuotationDefaults,
  useQuotationMutations,
  useQuotationProjects,
  fetchQuotationPdfLink,
  downloadQuotationPdfDirect,
  downloadQuotationDocxDirect,
  openPdfTabPlaceholder,
  showPdfTabError,
  type QuotationItemDto,
  type QuotationOwner,
  type QuotationProjectOptionDto,
  type QuotationStatus,
} from '../hooks/useQuotations';
import {
  useQuotationTemplate,
  useQuotationTemplateDefaults,
  useQuotationTemplatesList,
  useServiceOptions,
} from '../hooks/useQuotationTemplates';
import { ConfirmDialog } from '../components/common/ConfirmDialog';
import { QuotationPhotoManager } from '../components/quotations/QuotationPhotoManager';
import {
  QuotationRichTextField,
  QuotationRichTextProvider,
  QuotationStickyToolbar,
} from '../components/quotations/QuotationRichText';
import { parseApiError } from '../utils/error';
import { gstTermsConflict, termsWithGstIncluded } from '../utils/gst-terms';
import { templatesForService } from '../utils/template-service';
import { Spinner } from '@/shared/ui/Loader';

const INPUT =
  'w-full rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 transition focus:border-blue-500 focus:outline-hidden focus:ring-4 focus:ring-blue-500/10 disabled:bg-slate-50 disabled:text-slate-600';

const STATUS_BADGE: Record<QuotationStatus, string> = {
  draft: 'bg-slate-100 text-slate-700',
  sent: 'bg-blue-50 text-blue-700',
  accepted: 'bg-emerald-50 text-emerald-700',
  rejected: 'bg-rose-50 text-rose-700',
};

const emptyItem = (index: number): QuotationItemDto => ({
  sr_no: index + 1,
  service_name: '',
  description: '',
  key_features: '',
  unit: 'Each',
  amount: null,
  amount_note: '',
  sort_order: index + 1,
});

function formatInr(val: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 2,
  }).format(val);
}

function buildProjectOverviewText(
  project: QuotationProjectOptionDto,
  fallbackOverview: string,
): { overview: string; highlights: string } {
  const techParts = [
    project.tech_frontend ? `Frontend: ${project.tech_frontend}` : null,
    project.tech_backend ? `Backend: ${project.tech_backend}` : null,
    project.tech_database ? `Database: ${project.tech_database}` : null,
    project.tech_cloud ? `Cloud: ${project.tech_cloud}` : null,
  ].filter(Boolean);

  const hasDescription = Boolean(project.description && project.description.trim() !== '');
  const overview = hasDescription
    ? project.description!.trim()
    : fallbackOverview;

  const detailLines = [
    `Project: ${project.project_name}`,
    `Category: ${project.other_category || project.category} (${project.project_type})`,
    project.client_name ? `Client: ${project.client_name}` : null,
    `Timeline: ${project.start_date} to ${project.deadline}`,
    techParts.length > 0 ? `Tech Stack: ${techParts.join(' | ')}` : null,
  ]
    .filter(Boolean)
    .map((line) => `• ${line}`);

  return {
    overview,
    highlights: detailLines.join('\n'),
  };
}

export const QuotationFormPage: React.FC = () => {
  const { id, quotationId: quotationIdParam } = useParams<{ id: string; quotationId?: string }>();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const ownerId = Number(id);
  const isLeadRoute = location.pathname.startsWith('/sales/leads/');
  const owner: QuotationOwner = useMemo(
    () => ({ type: isLeadRoute ? 'lead' : 'client', id: ownerId }),
    [isLeadRoute, ownerId],
  );
  const baseOwnerPath = isLeadRoute ? `/sales/leads/${ownerId}` : `/sales/clients/${ownerId}`;

  const quotationId = quotationIdParam ? Number(quotationIdParam) : undefined;
  const serviceParam = searchParams.get('service') ?? '';
  const templateIdParam = searchParams.get('templateId');
  const templateIdNum = templateIdParam ? Number(templateIdParam) : undefined;
  const projectIdParam = searchParams.get('projectId');
  const initialProjectId = projectIdParam ? Number(projectIdParam) : undefined;
  const isNew = !quotationId;
  const navigate = useNavigate();

  const { data: clientResponse } = useSalesClientControllerGet(ownerId, {
    query: { enabled: Boolean(!isLeadRoute && ownerId && !isNaN(ownerId)), staleTime: 1000 * 60 * 5 },
  });
  const clientDetail = (
    (clientResponse as unknown as { data?: ClientDetailResponse })?.data ??
    (clientResponse as unknown as ClientDetailResponse | undefined)
  );
  const clientContacts = clientDetail?.contacts ?? [];

  const { data: leadResponse } = useSalesLeadControllerGet(ownerId, {
    query: { enabled: Boolean(isLeadRoute && ownerId && !isNaN(ownerId)), staleTime: 1000 * 60 * 5 },
  });
  const leadDetail = (
    (leadResponse as unknown as { data?: LeadDetailResponse })?.data ??
    (leadResponse as unknown as LeadDetailResponse | undefined)
  );

  const [selectedTemplateId, setSelectedTemplateId] = useState<number | undefined>(templateIdNum);
  const { data: existing, isLoading, isError, refetch } = useQuotation(owner, quotationId);
  const { data: selectedTemplate, isLoading: loadingTemplate } = useQuotationTemplate(selectedTemplateId);
  const { data: templateDefaults } = useQuotationTemplateDefaults(isNew && !selectedTemplateId);
  const { data: preparedDefaults } = useQuotationDefaults(owner, isNew);
  const { data: serviceOptions = [] } = useServiceOptions();
  const { data: allActiveTemplates = [] } = useQuotationTemplatesList({ is_active: true });
  const { create, updateDraft, setStatus, revise } = useQuotationMutations(owner);

  const today = new Date().toISOString().slice(0, 10);

  // Form state
  const [quotationDate, setQuotationDate] = useState(today);
  const [validUntil, setValidUntil] = useState('');
  const [templateId, setTemplateId] = useState<number | null>(templateIdNum ?? null);
  const [serviceType, setServiceType] = useState(serviceParam);
  const [projectId, setProjectId] = useState<number | null>(initialProjectId ?? null);
  const [contactPerson, setContactPerson] = useState('');
  const [kindAttnClientName, setKindAttnClientName] = useState('');
  const [kindAttnCompanyName, setKindAttnCompanyName] = useState('');
  const [kindAttnLocation, setKindAttnLocation] = useState('');
  const [preparedByName, setPreparedByName] = useState('');
  const [preparedByDate, setPreparedByDate] = useState(today);
  const [preparedByEmail, setPreparedByEmail] = useState('');
  const [preparedByPhone, setPreparedByPhone] = useState('');
  const [title, setTitle] = useState('');
  const [aboutUs, setAboutUs] = useState('');
  const [majorServices, setMajorServices] = useState('');
  const [systemOverview, setSystemOverview] = useState('');
  const [keyHighlights, setKeyHighlights] = useState('');
  const [objective, setObjective] = useState('');
  const [termsAndConditions, setTermsAndConditions] = useState('');
  const [signatureBlock, setSignatureBlock] = useState('');
  const [coverPhoto, setCoverPhoto] = useState<string | null>(null);
  const [aboutPhoto, setAboutPhoto] = useState<string | null>(null);
  const [logoPhoto, setLogoPhoto] = useState<string | null>(null);
  const [gstPercentInput, setGstPercentInput] = useState('0');
  const [items, setItems] = useState<QuotationItemDto[]>([]);

  const [overviewEditedByUser, setOverviewEditedByUser] = useState(false);
  const [pendingOverwrite, setPendingOverwrite] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    apply: () => void;
  } | null>(null);
  const [appliedInitialTemplateId, setAppliedInitialTemplateId] = useState<number | null>(null);
  const [appliedInitialProject, setAppliedInitialProject] = useState(false);
  const [projectSearch, setProjectSearch] = useState('');
  const [projectDropdownOpen, setProjectDropdownOpen] = useState(false);
  const debouncedProjectSearch = useDebounce(projectSearch, 200);
  const { data: projectOptions = [], isLoading: loadingProjects } = useQuotationProjects(
    owner,
    debouncedProjectSearch,
    true,
  );

  const [formError, setFormError] = useState<string | null>(null);
  const [isDirty, setIsDirty] = useState(false);
  const [leaveConfirmOpen, setLeaveConfirmOpen] = useState(false);
  const [pendingSaveAction, setPendingSaveAction] = useState<
    'preview' | 'docx' | 'download' | 'mark_sent' | null
  >(null);
  const [pdfBusy, setPdfBusy] = useState<'preview' | 'download' | 'docx' | null>(null);

  const readOnly = Boolean(existing && existing.status !== 'draft');

  useEffect(() => {
    if (!isDirty || readOnly) return undefined;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [isDirty, readOnly]);

  // Pre-fill prepared by defaults for new quotation
  useEffect(() => {
    if (isNew && preparedDefaults) {
      setPreparedByName((prev) => prev || preparedDefaults.name);
      setPreparedByDate((prev) => prev || preparedDefaults.date);
      setPreparedByEmail((prev) => prev || preparedDefaults.email || '');
      setPreparedByPhone((prev) => prev || preparedDefaults.phone || '');
    }
  }, [isNew, preparedDefaults]);

  // Pre-fill Kind Attn from the open client or lead record on new quotation
  useEffect(() => {
    if (!isNew) return;
    if (clientDetail) {
      setKindAttnCompanyName((prev) => prev || clientDetail.company.name);
      const loc = [clientDetail.company.city, clientDetail.company.state].filter(Boolean).join(', ');
      if (loc) setKindAttnLocation((prev) => prev || loc);
      const primary =
        clientDetail.contacts.find((c) => c.is_primary) ?? clientDetail.contacts[0];
      if (primary) {
        setKindAttnClientName((prev) => prev || primary.name);
        setContactPerson((prev) => prev || primary.name);
      }
    } else if (leadDetail) {
      setKindAttnCompanyName((prev) => prev || leadDetail.company.name);
      const loc = [leadDetail.company.city, leadDetail.company.state].filter(Boolean).join(', ');
      if (loc) setKindAttnLocation((prev) => prev || loc);
      if (leadDetail.primary_contact) {
        setKindAttnClientName((prev) => prev || leadDetail.primary_contact!.name);
        setContactPerson((prev) => prev || leadDetail.primary_contact!.name);
      }
    }
  }, [isNew, clientDetail, leadDetail]);

  const applyTemplateToForm = (
    tpl: NonNullable<typeof selectedTemplate>,
    activeProject: QuotationProjectOptionDto | undefined,
    preserveService?: string,
  ) => {
    setTemplateId(tpl.template_id);
    setServiceType(preserveService || tpl.service_type);
    setTitle(tpl.title);
    setAboutUs(tpl.about_us);
    setMajorServices(tpl.major_services);
    setObjective(tpl.objective ?? '');
    setTermsAndConditions(tpl.terms_and_conditions ?? '');
    setSignatureBlock(tpl.signature_block ?? '');
    setItems(
      tpl.items.map((it, idx) => ({
        sr_no: idx + 1,
        service_name: it.service_name,
        description: it.description ?? '',
        key_features: it.key_features ?? '',
        unit: it.unit ?? '',
        amount: it.amount ?? null,
        amount_note: it.amount_note ?? '',
        sort_order: idx + 1,
      })),
    );
    if (activeProject) {
      const built = buildProjectOverviewText(activeProject, tpl.system_overview ?? '');
      setSystemOverview(built.overview);
      setKeyHighlights(built.highlights || tpl.key_highlights || '');
    } else {
      // No project selected: the template's own overview, like its title, items and terms
      setSystemOverview(tpl.system_overview ?? '');
      setKeyHighlights(tpl.key_highlights ?? '');
    }
    setOverviewEditedByUser(false);
  };

  // Pre-fill from selected template when creating a new quotation or switching template
  useEffect(() => {
    if (!selectedTemplate) return;
    if (isNew && appliedInitialTemplateId !== selectedTemplate.template_id) {
      const activeProject = projectId
        ? projectOptions.find((p) => p.project_id === projectId)
        : undefined;
      applyTemplateToForm(selectedTemplate, activeProject, serviceParam || undefined);
      setAppliedInitialTemplateId(selectedTemplate.template_id);
    } else if (!isNew && appliedInitialTemplateId !== null && appliedInitialTemplateId !== selectedTemplate.template_id) {
      const activeProject = projectId
        ? projectOptions.find((p) => p.project_id === projectId)
        : undefined;
      applyTemplateToForm(selectedTemplate, activeProject, serviceType || undefined);
      setAppliedInitialTemplateId(selectedTemplate.template_id);
    }
  }, [isNew, selectedTemplate, appliedInitialTemplateId, projectId, projectOptions, serviceParam, serviceType]);

  // Pre-fill project-linked fields once projectOptions finish loading for initialProjectId
  useEffect(() => {
    if (isNew && initialProjectId && !appliedInitialProject && projectOptions.length > 0) {
      const match = projectOptions.find((p) => p.project_id === initialProjectId);
      if (match) {
        const built = buildProjectOverviewText(match, selectedTemplate?.system_overview ?? '');
        setProjectId(match.project_id);
        setSystemOverview(built.overview);
        setKeyHighlights(built.highlights || selectedTemplate?.key_highlights || '');
        setAppliedInitialProject(true);
      }
    }
  }, [isNew, initialProjectId, appliedInitialProject, projectOptions, selectedTemplate]);

  // Fallback defaults when starting without a template
  useEffect(() => {
    if (isNew && !selectedTemplateId && templateDefaults) {
      setAboutUs((prev) => prev || templateDefaults.about_us);
      setMajorServices((prev) => prev || templateDefaults.major_services);
      setTermsAndConditions((prev) => prev || templateDefaults.terms_and_conditions);
      setSignatureBlock((prev) => prev || templateDefaults.signature_block);
    }
  }, [isNew, selectedTemplateId, templateDefaults]);

  // Hydrate existing quotation
  useEffect(() => {
    if (existing) {
      setQuotationDate(existing.quotation_date);
      setValidUntil(existing.valid_until ?? '');
      setTemplateId(existing.template_id);
      if (existing.template_id) {
        setSelectedTemplateId(existing.template_id);
        setAppliedInitialTemplateId(existing.template_id);
      }
      setServiceType(existing.service_type);
      setProjectId(existing.project_id);
      setContactPerson(existing.contact_person ?? '');
      setKindAttnClientName(existing.kind_attn_client_name ?? '');
      setKindAttnCompanyName(existing.kind_attn_company_name);
      setKindAttnLocation(existing.kind_attn_location ?? '');
      setPreparedByName(existing.prepared_by_name);
      setPreparedByDate(existing.prepared_by_date);
      setPreparedByEmail(existing.prepared_by_email ?? '');
      setPreparedByPhone(existing.prepared_by_phone ?? '');
      setTitle(existing.title);
      setAboutUs(existing.about_us);
      setMajorServices(existing.major_services);
      setSystemOverview(existing.system_overview ?? '');
      setKeyHighlights(existing.key_highlights ?? '');
      setObjective(existing.objective ?? '');
      setTermsAndConditions(existing.terms_and_conditions ?? '');
      setSignatureBlock(existing.signature_block ?? '');
      setCoverPhoto(existing.cover_photo ?? null);
      setAboutPhoto(existing.about_photo ?? null);
      setLogoPhoto(existing.logo_photo ?? null);
      setGstPercentInput(String(existing.gst_percent ?? 0));
      setItems(
        existing.items.map((it, idx) => ({
          ...it,
          sr_no: idx + 1,
          sort_order: idx + 1,
          description: it.description ?? '',
          key_features: it.key_features ?? '',
          unit: it.unit ?? '',
          amount_note: it.amount_note ?? '',
        })),
      );
      setOverviewEditedByUser(false);
    }
  }, [existing]);

  const numericTotal = useMemo(
    () =>
      items.reduce((sum, it) => {
        if (it.amount !== null && it.amount !== undefined && String(it.amount) !== '') {
          const n = Number(it.amount);
          if (Number.isFinite(n)) return sum + n;
        }
        const note = it.amount_note?.trim() ?? '';
        if (note && /^\d+(\.\d+)?$/.test(note)) {
          const n = Number(note);
          if (Number.isFinite(n)) return sum + n;
        }
        return sum;
      }, 0),
    [items],
  );

  const parsedGstPercent = useMemo(() => {
    const n = Number(gstPercentInput);
    if (!Number.isFinite(n) || n < 0) return 0;
    return Math.min(100, Math.round(n * 100) / 100);
  }, [gstPercentInput]);

  const gstAmount = useMemo(
    () => Math.round(numericTotal * parsedGstPercent) / 100,
    [numericTotal, parsedGstPercent],
  );

  const grandTotal = useMemo(
    () => Math.round((numericTotal + gstAmount) * 100) / 100,
    [numericTotal, gstAmount],
  );

  const offerPreview = useMemo(() => {
    if (existing) return existing.offer_number;
    const d = quotationDate ? new Date(`${quotationDate}T00:00:00Z`) : new Date();
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const yy = String(d.getUTCFullYear()).slice(-2);
    const comp = kindAttnCompanyName.trim().replace(/\//g, '-') || 'Company Name';
    const svc = serviceType.trim().replace(/\//g, '-') || 'Service';
    return `Vernoxy Media/${comp}/${svc}/${mm}${yy}/001/00`;
  }, [existing, quotationDate, kindAttnCompanyName, serviceType]);

  const gstWarning = useMemo(() => gstTermsConflict(termsAndConditions, parsedGstPercent), [termsAndConditions, parsedGstPercent]);
  const correctedTerms = useMemo(
    () => (gstWarning ? termsWithGstIncluded(termsAndConditions, parsedGstPercent) : null),
    [gstWarning, termsAndConditions, parsedGstPercent],
  );

  const filteredTemplates = useMemo(
    () => templatesForService(allActiveTemplates, serviceType, serviceOptions.map((s) => s.label)),
    [allActiveTemplates, serviceType, serviceOptions],
  );

  const applyProjectSelection = (project: QuotationProjectOptionDto | null) => {
    if (!project) {
      setProjectId(null);
      setSystemOverview('');
      setKeyHighlights('');
      setOverviewEditedByUser(false);
      setProjectDropdownOpen(false);
      setProjectSearch('');
      return;
    }
    const built = buildProjectOverviewText(project, selectedTemplate?.system_overview ?? '');
    setProjectId(project.project_id);
    setSystemOverview(built.overview);
    setKeyHighlights(built.highlights || selectedTemplate?.key_highlights || '');
    if (!kindAttnClientName.trim() && project.client_name) {
      setKindAttnClientName(project.client_name);
    }
    setOverviewEditedByUser(false);
    setProjectDropdownOpen(false);
    setProjectSearch('');
  };

  const handleSelectProject = (project: QuotationProjectOptionDto | null) => {
    if (project?.project_id === projectId || (!project && !projectId)) {
      setProjectDropdownOpen(false);
      return;
    }
    if (isDirty || overviewEditedByUser) {
      setPendingOverwrite({
        title: 'Overwrite Edited Project Fields?',
        message: 'Changing the project will replace the project-linked overview and highlights. Do you want to overwrite your edits?',
        confirmLabel: 'Overwrite Edits',
        apply: () => applyProjectSelection(project),
      });
      setProjectDropdownOpen(false);
      return;
    }
    applyProjectSelection(project);
  };

  const handleServiceChange = (nextService: string) => {
    if (nextService === serviceType) return;
    const apply = () => {
      setServiceType(nextService);
      const matching = templatesForService(allActiveTemplates, nextService, serviceOptions.map((s) => s.label));
      if (templateId && !matching.some((t) => t.template_id === templateId)) {
        setTemplateId(null);
        setSelectedTemplateId(undefined);
      }
    };
    if (isDirty) {
      setPendingOverwrite({
        title: 'Change Service?',
        message: 'You have unsaved edits on this quotation. Changing the service may require selecting a different template. Continue?',
        confirmLabel: 'Change Service',
        apply,
      });
      return;
    }
    apply();
  };

  const handleTemplateChange = (nextTemplateIdStr: string) => {
    const nextId = nextTemplateIdStr ? Number(nextTemplateIdStr) : null;
    if (nextId === templateId) return;
    const apply = () => {
      setTemplateId(nextId);
      setSelectedTemplateId(nextId ?? undefined);
      if (nextId) {
        setAppliedInitialTemplateId(null);
      }
    };
    if (isDirty) {
      setPendingOverwrite({
        title: 'Overwrite Edits With New Template?',
        message: 'Switching the quotation template will replace the template-filled sections and items with the new template defaults. Continue?',
        confirmLabel: 'Overwrite & Apply Template',
        apply,
      });
      return;
    }
    apply();
  };

  const patchItem = (idx: number, patch: Partial<QuotationItemDto>) => {
    setItems((prev) => prev.map((it, i) => (i === idx ? { ...it, ...patch } : it)));
  };

  const addItem = () => {
    setItems((prev) => [...prev, emptyItem(prev.length)]);
  };

  const removeItem = (idx: number) => {
    setItems((prev) =>
      prev
        .filter((_, i) => i !== idx)
        .map((it, i) => ({ ...it, sr_no: i + 1, sort_order: i + 1 })),
    );
  };

  const moveItem = (idx: number, dir: -1 | 1) => {
    const nextIdx = idx + dir;
    if (nextIdx < 0 || nextIdx >= items.length) return;
    setItems((prev) => {
      const copy = [...prev];
      const [moved] = copy.splice(idx, 1);
      copy.splice(nextIdx, 0, moved);
      return copy.map((it, i) => ({ ...it, sr_no: i + 1, sort_order: i + 1 }));
    });
  };

  const buildPayload = () => ({
    quotation_date: quotationDate,
    valid_until: validUntil || null,
    template_id: templateId,
    service_type: serviceType.trim(),
    project_id: projectId,
    contact_person: contactPerson.trim() || null,
    kind_attn_client_name: kindAttnClientName.trim() || null,
    kind_attn_company_name: kindAttnCompanyName.trim(),
    kind_attn_location: kindAttnLocation.trim() || null,
    prepared_by_name: preparedByName.trim(),
    prepared_by_date: preparedByDate,
    prepared_by_email: preparedByEmail.trim() || null,
    prepared_by_phone: preparedByPhone.trim() || null,
    title: title.trim(),
    about_us: aboutUs,
    major_services: majorServices,
    system_overview: systemOverview || null,
    key_highlights: keyHighlights || null,
    objective: objective || null,
    terms_and_conditions: termsAndConditions || null,
    signature_block: signatureBlock || null,
    cover_photo: coverPhoto,
    about_photo: aboutPhoto,
    logo_photo: logoPhoto,
    gst_percent: parsedGstPercent,
    items: items.map((it, idx) => ({
      sr_no: idx + 1,
      service_name: it.service_name.trim(),
      description: it.description || null,
      key_features: it.key_features || null,
      unit: it.unit?.trim() || null,
      amount: it.amount ?? null,
      amount_note: it.amount_note?.trim() || null,
      sort_order: idx + 1,
    })),
  });

  const validateClient = (): string | null => {
    if (!kindAttnCompanyName.trim()) return 'Company Name in Kind Attn is required.';
    if (!serviceType.trim()) return 'Service Type is required.';
    if (!title.trim()) return 'Quotation Title is required.';
    if (!preparedByName.trim()) return 'Prepared By Name is required.';
    if (!aboutUs.trim()) return 'About Us cannot be empty.';
    if (!majorServices.trim()) return 'Our Major Services cannot be empty.';
    if (gstPercentInput.trim() !== '') {
      const gst = Number(gstPercentInput);
      if (!Number.isFinite(gst) || gst < 0 || gst > 100) {
        return 'GST percentage must be between 0 and 100.';
      }
    }
    for (let i = 0; i < items.length; i++) {
      if (!items[i].service_name.trim()) return `Commercial item #${i + 1} requires a service name.`;
    }
    return null;
  };

  const handleSave = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (readOnly) return;
    setFormError(null);
    const errMsg = validateClient();
    if (errMsg) {
      setFormError(errMsg);
      return;
    }
    try {
      if (isNew) {
        const created = await create.mutateAsync(buildPayload());
        setIsDirty(false);
        navigate(`${baseOwnerPath}/quotations/${created.quotation_id}/edit`, { replace: true });
      } else if (quotationId) {
        await updateDraft.mutateAsync({ id: quotationId, payload: buildPayload() });
        setIsDirty(false);
      }
    } catch (err) {
      setFormError(parseApiError(err).message);
    }
  };

  const ensureSavedQuotationId = async (): Promise<number | null> => {
    if (readOnly) {
      return quotationId ?? null;
    }
    const errMsg = validateClient();
    if (errMsg) {
      throw new Error(errMsg);
    }
    if (isNew) {
      const created = await create.mutateAsync(buildPayload());
      setIsDirty(false);
      navigate(`${baseOwnerPath}/quotations/${created.quotation_id}/edit`, { replace: true });
      return created.quotation_id;
    }
    if (quotationId) {
      if (isDirty) {
        await updateDraft.mutateAsync({ id: quotationId, payload: buildPayload() });
        setIsDirty(false);
      }
      return quotationId;
    }
    return null;
  };

  const executePreviewPdf = async () => {
    setFormError(null);
    const win = openPdfTabPlaceholder();
    setPdfBusy('preview');
    try {
      const targetId = await ensureSavedQuotationId();
      if (!targetId) {
        throw new Error('Could not determine quotation ID.');
      }
      const link = await fetchQuotationPdfLink(owner, targetId);
      if (win && !win.closed) {
        win.location.replace(link.url);
      } else {
        window.open(link.url, '_blank');
      }
    } catch (err) {
      const msg = parseApiError(err).message || (err instanceof Error ? err.message : 'Could not generate PDF.');
      showPdfTabError(win, msg);
      setFormError(msg);
    } finally {
      setPdfBusy(null);
    }
  };

  const executeDownloadPdf = async () => {
    setFormError(null);
    setPdfBusy('download');
    try {
      const targetId = await ensureSavedQuotationId();
      if (!targetId) {
        throw new Error('Could not determine quotation ID.');
      }
      await downloadQuotationPdfDirect(owner, targetId);
    } catch (err) {
      const msg = parseApiError(err).message || (err instanceof Error ? err.message : 'Could not download PDF.');
      setFormError(msg);
    } finally {
      setPdfBusy(null);
    }
  };

  const executeDownloadDocx = async () => {
    setFormError(null);
    setPdfBusy('docx');
    try {
      const targetId = await ensureSavedQuotationId();
      if (!targetId) {
        throw new Error('Could not determine quotation ID.');
      }
      await downloadQuotationDocxDirect(owner, targetId);
    } catch (err) {
      const msg = parseApiError(err).message || (err instanceof Error ? err.message : 'Could not download Word document.');
      setFormError(msg);
    } finally {
      setPdfBusy(null);
    }
  };

  const executeMarkSent = async () => {
    setFormError(null);
    const errMsg = validateClient();
    if (errMsg) {
      setFormError(errMsg);
      return;
    }
    try {
      let targetId = quotationId;
      if (isNew) {
        const created = await create.mutateAsync(buildPayload());
        setIsDirty(false);
        targetId = created.quotation_id;
      } else if (targetId && isDirty) {
        await updateDraft.mutateAsync({ id: targetId, payload: buildPayload() });
        setIsDirty(false);
      }
      if (targetId) {
        await setStatus.mutateAsync({ id: targetId, status: 'sent' });
        navigate(`${baseOwnerPath}/quotations/${targetId}`, { replace: true });
      }
    } catch (err) {
      setFormError(parseApiError(err).message);
    }
  };

  const triggerActionWithUnsavedCheck = (
    action: 'preview' | 'docx' | 'download' | 'mark_sent',
  ) => {
    if (!readOnly && (isDirty || isNew)) {
      setPendingSaveAction(action);
      return;
    }
    if (action === 'preview') void executePreviewPdf();
    else if (action === 'docx') void executeDownloadDocx();
    else if (action === 'download') void executeDownloadPdf();
    else if (action === 'mark_sent') void executeMarkSent();
  };

  const handleConfirmPendingSaveAction = async () => {
    const action = pendingSaveAction;
    setPendingSaveAction(null);
    if (!action) return;
    if (action === 'preview') await executePreviewPdf();
    else if (action === 'docx') await executeDownloadDocx();
    else if (action === 'download') await executeDownloadPdf();
    else if (action === 'mark_sent') await executeMarkSent();
  };

  const handleStatusChange = async (status: QuotationStatus) => {
    if (!quotationId) return;
    setFormError(null);
    try {
      await setStatus.mutateAsync({ id: quotationId, status });
    } catch (err) {
      setFormError(parseApiError(err).message);
    }
  };

  const handleRevise = async () => {
    if (!quotationId) return;
    setFormError(null);
    try {
      const next = await revise.mutateAsync(quotationId);
      navigate(`${baseOwnerPath}/quotations/${next.quotation_id}/edit`);
    } catch (err) {
      setFormError(parseApiError(err).message);
    }
  };

  if (isLoading || (isNew && selectedTemplateId && loadingTemplate)) {
    return (
      <div className="flex items-center justify-center py-24 text-sm text-slate-500">
        <Spinner className="mr-2 h-5 w-5 text-blue-600" />
        Loading quotation...
      </div>
    );
  }

  if (!isNew && isError) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
        <AlertCircle className="mx-auto h-8 w-8 text-rose-500" />
        <p className="mt-2 text-sm font-semibold text-rose-800">Failed to load quotation.</p>
        <div className="mt-4 flex justify-center gap-2">
          <button
            type="button"
            onClick={() => refetch()}
            className="rounded-xl border border-rose-200 bg-white px-4 py-2 text-xs font-semibold text-rose-700"
          >
            Retry
          </button>
          <Link
            to={baseOwnerPath}
            className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white"
          >
            Back
          </Link>
        </div>
      </div>
    );
  }

  const saving = create.isPending || updateDraft.isPending || setStatus.isPending || revise.isPending;
  const currentRev = existing ? String(existing.revision).padStart(2, '0') : '00';
  const selectedProjectObj = projectOptions.find((p) => p.project_id === projectId);
  const showProjectDropdown = owner.type === 'client' || projectOptions.length > 0;

  const handleBackClick = () => {
    if (isDirty && !readOnly) {
      setLeaveConfirmOpen(true);
      return;
    }
    navigate(baseOwnerPath);
  };

  return (
    <QuotationRichTextProvider>
    <form
      onSubmit={handleSave}
      onChange={() => {
        if (!readOnly) setIsDirty(true);
      }}
      className="mx-auto max-w-5xl space-y-6 pb-16"
    >
      {/* ONE Sticky Action Bar + Rich Text Toolbar */}
      <div className="sticky top-[60px] z-20 space-y-2.5 rounded-2xl border border-slate-200/90 bg-white/95 px-4 py-3 shadow-sm backdrop-blur-md">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={handleBackClick}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" />
              Back
            </button>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg font-bold text-slate-900 truncate">
                  {isNew ? 'Create Quotation' : readOnly ? 'View Quotation' : 'Edit Draft Quotation'}
                </h1>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-700">
                  Rev {currentRev}
                </span>
                {existing && (
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_BADGE[existing.status]}`}
                  >
                    {existing.status}
                  </span>
                )}
              </div>
              <p className="mt-0.5 truncate font-mono text-[11px] text-blue-700">{offerPreview}</p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {!readOnly && (
              <button
                type="submit"
                disabled={saving || pdfBusy !== null}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs transition hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
              >
                {saving ? <Spinner className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
                Save as Draft
              </button>
            )}
            <button
              type="button"
              disabled={saving || pdfBusy !== null}
              onClick={() => triggerActionWithUnsavedCheck('preview')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-xs hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
            >
              {pdfBusy === 'preview' ? <Spinner className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
              Preview
            </button>
            <button
              type="button"
              disabled={saving || pdfBusy !== null}
              onClick={() => triggerActionWithUnsavedCheck('docx')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-700 shadow-xs hover:bg-blue-100 disabled:opacity-60 cursor-pointer"
            >
              {pdfBusy === 'docx' ? <Spinner className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
              Download as Word
            </button>
            <button
              type="button"
              disabled={saving || pdfBusy !== null}
              onClick={() => triggerActionWithUnsavedCheck('download')}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700 shadow-xs hover:bg-emerald-100 disabled:opacity-60 cursor-pointer"
            >
              {pdfBusy === 'download' ? <Spinner className="h-3.5 w-3.5" /> : <Download className="h-3.5 w-3.5" />}
              Download as PDF
            </button>
            {!readOnly && (
              <button
                type="button"
                disabled={saving || pdfBusy !== null}
                onClick={() => triggerActionWithUnsavedCheck('mark_sent')}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-emerald-700 disabled:opacity-60 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
                Mark as Sent
              </button>
            )}
            {existing && existing.status === 'sent' && (
              <>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleStatusChange('accepted')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Accepted
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleStatusChange('rejected')}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Rejected
                </button>
              </>
            )}
            {readOnly && (
              <button
                type="button"
                disabled={saving}
                onClick={handleRevise}
                className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 px-3.5 py-2 text-xs font-semibold text-white shadow-xs transition hover:bg-blue-700 disabled:opacity-60"
              >
                <GitBranch className="h-3.5 w-3.5" />
                Revise
              </button>
            )}
          </div>
        </div>

        {!readOnly && <QuotationStickyToolbar readOnly={readOnly} />}
      </div>

      {readOnly && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            This quotation is locked ({existing?.status}). Click <strong>Revise</strong> to create a new editable draft revision.
          </span>
        </div>
      )}

      {existing && existing.revisions.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs">
          <span className="font-semibold text-slate-600">Revisions:</span>
          {existing.revisions.map((rev) => {
            const active = rev.quotation_id === existing.quotation_id;
            return (
              <Link
                key={rev.quotation_id}
                to={
                  rev.status === 'draft'
                    ? `${baseOwnerPath}/quotations/${rev.quotation_id}/edit`
                    : `${baseOwnerPath}/quotations/${rev.quotation_id}`
                }
                className={`rounded-lg px-2.5 py-1 font-semibold transition ${active
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
              >
                Rev {String(rev.revision).padStart(2, '0')} ({rev.status})
              </Link>
            );
          })}
        </div>
      )}

      {formError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      {/* 1. Cover */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <h2 className="text-base font-bold text-slate-900">1. Cover Details</h2>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <div className="sm:col-span-2">
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Quotation Title <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              disabled={readOnly}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Budgetary Quotation of Student Teacher Data Management System"
              className={INPUT}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Service <span className="text-rose-500">*</span>
            </label>
            <select
              disabled={readOnly}
              value={serviceType}
              onChange={(e) => handleServiceChange(e.target.value)}
              className={INPUT}
            >
              <option value="">Select a service...</option>
              {serviceType &&
                !serviceOptions.some((s) => s.label === serviceType) && (
                  <option value={serviceType}>{serviceType}</option>
                )}
              {serviceOptions.map((s) => (
                <option key={s.code} value={s.label}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Quotation Template
            </label>
            <select
              disabled={readOnly || !serviceType.trim()}
              value={templateId ?? ''}
              onChange={(e) => handleTemplateChange(e.target.value)}
              className={INPUT}
            >
              <option value="">
                {!serviceType.trim()
                  ? 'Select a service first...'
                  : filteredTemplates.length === 0
                    ? 'No active templates for this service'
                    : 'Select a template...'}
              </option>
              {templateId &&
                selectedTemplate &&
                !filteredTemplates.some((t) => t.template_id === templateId) && (
                  <option value={templateId}>{selectedTemplate.name}</option>
                )}
              {filteredTemplates.map((t) => (
                <option key={t.template_id} value={t.template_id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Offer Number (Server Generated)
            </label>
            <input type="text" disabled value={offerPreview} className={`${INPUT} font-mono text-xs`} />
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">
              Quotation Date <span className="text-rose-500">*</span>
            </label>
            <input
              type="date"
              disabled={readOnly}
              value={quotationDate}
              onChange={(e) => setQuotationDate(e.target.value)}
              className={INPUT}
            />
          </div>

          <div>
            <label htmlFor="quotation-valid-until" className="mb-1.5 block text-xs font-semibold text-slate-700">
              Valid Until <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <input
              id="quotation-valid-until"
              type="date"
              disabled={readOnly}
              min={quotationDate || undefined}
              value={validUntil}
              onChange={(e) => setValidUntil(e.target.value)}
              className={INPUT}
            />
            {validUntil && quotationDate && validUntil < quotationDate && (
              <p className="mt-1 text-xs font-medium text-rose-600">Valid until cannot be before the quotation date.</p>
            )}
          </div>

          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">Revision</label>
            <input type="text" disabled value={currentRev} className={INPUT} />
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4">
          <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <h3 className="text-xs font-bold tracking-wide text-slate-500 uppercase">Kind Attn</h3>
            {!readOnly && clientContacts.length > 1 && (
              <div className="flex items-center gap-2">
                <label className="text-xs font-medium text-slate-600">Choose contact:</label>
                <select
                  value=""
                  onChange={(e) => {
                    const chosen = clientContacts.find((c) => String(c.person_id) === e.target.value);
                    if (chosen) {
                      setKindAttnClientName(chosen.name);
                      setContactPerson(chosen.name);
                    }
                  }}
                  className="rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 focus:border-blue-500 focus:outline-hidden"
                >
                  <option value="">Select from client contacts...</option>
                  {clientContacts.map((c) => (
                    <option key={c.person_id} value={c.person_id}>
                      {c.name}
                      {c.designation ? ` (${c.designation})` : ''}
                      {c.is_primary ? ' ★' : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Company Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                disabled={readOnly}
                value={kindAttnCompanyName}
                onChange={(e) => setKindAttnCompanyName(e.target.value)}
                placeholder="Client Company Name"
                className={INPUT}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Client Name</label>
              <input
                type="text"
                disabled={readOnly}
                value={kindAttnClientName}
                onChange={(e) => setKindAttnClientName(e.target.value)}
                placeholder="Client / Recipient Name"
                className={INPUT}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Location</label>
              <input
                type="text"
                disabled={readOnly}
                value={kindAttnLocation}
                onChange={(e) => setKindAttnLocation(e.target.value)}
                placeholder="City / State"
                className={INPUT}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Contact Person</label>
              <input
                type="text"
                disabled={readOnly}
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
                placeholder="Optional contact person"
                className={INPUT}
              />
            </div>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4">
          <h3 className="mb-3 text-xs font-bold tracking-wide text-slate-500 uppercase">Prepared By</h3>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                disabled={readOnly}
                value={preparedByName}
                onChange={(e) => setPreparedByName(e.target.value)}
                className={INPUT}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Date</label>
              <input
                type="date"
                disabled={readOnly}
                value={preparedByDate}
                onChange={(e) => setPreparedByDate(e.target.value)}
                className={INPUT}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Email Address</label>
              <input
                type="email"
                disabled={readOnly}
                value={preparedByEmail}
                onChange={(e) => setPreparedByEmail(e.target.value)}
                className={INPUT}
              />
            </div>
            <div>
              <label className="mb-1.5 block text-xs font-semibold text-slate-700">Contact Number</label>
              <input
                type="text"
                disabled={readOnly}
                value={preparedByPhone}
                onChange={(e) => setPreparedByPhone(e.target.value)}
                className={INPUT}
              />
            </div>
          </div>
        </div>

        <div className="border-t border-slate-100 pt-4">
          <QuotationPhotoManager
            coverPhoto={coverPhoto}
            aboutPhoto={aboutPhoto}
            logoPhoto={logoPhoto}
            onChangeCoverPhoto={(val) => {
              setCoverPhoto(val);
              if (!readOnly) setIsDirty(true);
            }}
            onChangeAboutPhoto={(val) => {
              setAboutPhoto(val);
              if (!readOnly) setIsDirty(true);
            }}
            onChangeLogoPhoto={(val) => {
              setLogoPhoto(val);
              if (!readOnly) setIsDirty(true);
            }}
            readOnly={readOnly}
          />
        </div>
      </section>

      {/* 2. About Us & Our Major Services */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div>
          <h2 className="text-base font-bold text-slate-900">2. About Us &amp; Our Major Services</h2>
          <p className="text-xs text-slate-500">
            Pre-filled from the template. Use the sticky toolbar above to format text.
          </p>
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
            About Us <span className="text-rose-500">*</span>
          </label>
          <QuotationRichTextField
            label="About Us"
            disabled={readOnly}
            value={aboutUs}
            onChange={(html) => {
              setAboutUs(html);
              if (!readOnly) setIsDirty(true);
            }}
            minHeightClass="min-h-[110px]"
          />
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
            Our Major Services <span className="text-rose-500">*</span>
          </label>
          <QuotationRichTextField
            label="Our Major Services"
            disabled={readOnly}
            value={majorServices}
            onChange={(html) => {
              setMajorServices(html);
              if (!readOnly) setIsDirty(true);
            }}
            minHeightClass="min-h-[220px]"
          />
        </div>
      </section>

      {/* 3. Project Overview */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900">3. Project Overview</h2>
            <p className="text-xs text-slate-500">
              Optionally pick a project to fill overview details, or edit the template overview directly.
            </p>
          </div>

          {!readOnly && showProjectDropdown && (
            <div className="relative w-full sm:w-80">
              <button
                type="button"
                onClick={() => setProjectDropdownOpen((o) => !o)}
                className="flex w-full items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2 text-left text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
              >
                <span className="inline-flex items-center gap-2 truncate">
                  <FolderKanban className="h-4 w-4 shrink-0 text-blue-600" />
                  <span className="truncate">
                    {selectedProjectObj
                      ? `${selectedProjectObj.project_no} · ${selectedProjectObj.project_name}`
                      : projectId
                        ? `Project #${projectId}`
                        : 'Select project (optional)'}
                  </span>
                </span>
                <span className="text-[11px] text-slate-400">▼</span>
              </button>

              {projectDropdownOpen && (
                <div className="absolute right-0 z-30 mt-1.5 w-full rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
                  <div className="relative mb-2">
                    <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                    <input
                      type="text"
                      value={projectSearch}
                      onChange={(e) => setProjectSearch(e.target.value)}
                      placeholder="Search projects..."
                      className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-2.5 pl-8 text-xs focus:border-blue-500 focus:bg-white focus:outline-hidden"
                    />
                  </div>
                  <div className="max-h-56 space-y-1 overflow-y-auto">
                    {projectId && (
                      <button
                        type="button"
                        onClick={() => handleSelectProject(null)}
                        className="w-full rounded-lg px-2.5 py-2 text-left text-xs font-medium text-slate-600 transition hover:bg-slate-100"
                      >
                        No project (manual entry)
                      </button>
                    )}
                    {loadingProjects ? (
                      <div className="flex items-center justify-center py-4 text-xs text-slate-500">
                        <Spinner className="mr-1.5 h-3.5 w-3.5" />
                        Loading...
                      </div>
                    ) : projectOptions.length === 0 ? (
                      <p className="py-3 text-center text-xs text-slate-500">No projects found.</p>
                    ) : (
                      projectOptions.map((p) => (
                        <button
                          key={p.project_id}
                          type="button"
                          onClick={() => handleSelectProject(p)}
                          className="w-full rounded-lg px-2.5 py-2 text-left text-xs transition hover:bg-blue-50"
                        >
                          <p className="font-semibold text-slate-900">
                            {p.project_no} · {p.project_name}
                          </p>
                          <p className="truncate text-[11px] text-slate-500">
                            {p.other_category || p.category}
                            {p.client_name ? ` · ${p.client_name}` : ''}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">System Overview</label>
          <QuotationRichTextField
            label="System Overview"
            disabled={readOnly}
            value={systemOverview}
            onChange={(html) => {
              setSystemOverview(html);
              setOverviewEditedByUser(true);
              if (!readOnly) setIsDirty(true);
            }}
            minHeightClass="min-h-[130px]"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">Key Highlights</label>
            <QuotationRichTextField
              label="Key Highlights"
              disabled={readOnly}
              value={keyHighlights}
              onChange={(html) => {
                setKeyHighlights(html);
                setOverviewEditedByUser(true);
                if (!readOnly) setIsDirty(true);
              }}
              minHeightClass="min-h-[130px]"
            />
          </div>
          <div>
            <label className="mb-1.5 block text-xs font-semibold text-slate-700">Objective</label>
            <QuotationRichTextField
              label="Objective"
              disabled={readOnly}
              value={objective}
              onChange={(html) => {
                setObjective(html);
                setOverviewEditedByUser(true);
                if (!readOnly) setIsDirty(true);
              }}
              minHeightClass="min-h-[130px]"
            />
          </div>
        </div>
      </section>

      {/* 4. Commercial Table */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-bold text-slate-900">4. Commercial Table ({items.length})</h2>
            <p className="text-xs text-slate-500">
              Add, remove, or reorder items. Enter a numeric amount or an amount note (e.g. Inclusive, As per actual).
            </p>
          </div>
          {!readOnly && (
            <button
              type="button"
              onClick={addItem}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              Add Item
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
            No commercial items yet.
          </div>
        ) : (
          <div className="space-y-4">
            {items.map((item, idx) => (
              <div key={idx} className="space-y-3 rounded-xl border border-slate-200 bg-slate-50/50 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-6 min-w-6 items-center justify-center rounded-md bg-blue-600 px-2 text-xs font-bold text-white">
                    #{idx + 1}
                  </span>
                  {!readOnly && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveItem(idx, -1)}
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                        title="Move Up"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === items.length - 1}
                        onClick={() => moveItem(idx, 1)}
                        className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-40"
                        title="Move Down"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeItem(idx)}
                        className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
                        title="Remove Item"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
                    <div className="sm:col-span-8">
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                        Service Name <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        disabled={readOnly}
                        value={item.service_name}
                        onChange={(e) => patchItem(idx, { service_name: e.target.value })}
                        className={INPUT}
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">Unit</label>
                      <input
                        type="text"
                        disabled={readOnly}
                        value={item.unit ?? ''}
                        onChange={(e) => patchItem(idx, { unit: e.target.value })}
                        className={INPUT}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">Amount (INR)</label>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        disabled={readOnly}
                        value={item.amount ?? ''}
                        onChange={(e) =>
                          patchItem(idx, {
                            amount: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        placeholder="Numeric or blank"
                        className={INPUT}
                      />
                    </div>
                    <div>
                      <label className="mb-1.5 block text-xs font-semibold text-slate-700">Amount Note</label>
                      <input
                        type="text"
                        disabled={readOnly}
                        value={item.amount_note ?? ''}
                        onChange={(e) => patchItem(idx, { amount_note: e.target.value })}
                        placeholder="e.g. Inclusive, As per actual"
                        className={INPUT}
                      />
                    </div>
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">Description</label>
                    <QuotationRichTextField
                      label={`Item #${idx + 1} Description`}
                      disabled={readOnly}
                      value={item.description ?? ''}
                      onChange={(html) => {
                        patchItem(idx, { description: html });
                        if (!readOnly) setIsDirty(true);
                      }}
                      minHeightClass="min-h-[85px]"
                    />
                  </div>

                  <div>
                    <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                      Key Features (bullets / line breaks)
                    </label>
                    <QuotationRichTextField
                      label={`Item #${idx + 1} Key Features`}
                      disabled={readOnly}
                      value={item.key_features ?? ''}
                      onChange={(html) => {
                        patchItem(idx, { key_features: html });
                        if (!readOnly) setIsDirty(true);
                      }}
                      minHeightClass="min-h-[130px]"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="space-y-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3">
              <label
                htmlFor="quotation-gst-percent"
                className="text-xs font-semibold text-slate-700 whitespace-nowrap"
              >
                GST (%)
              </label>
              <input
                id="quotation-gst-percent"
                type="text"
                inputMode="decimal"
                disabled={readOnly}
                value={gstPercentInput}
                onWheel={(e) => e.currentTarget.blur()}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '' || /^\d{0,3}(\.\d{0,2})?$/.test(val)) {
                    setGstPercentInput(val);
                  }
                }}
                placeholder="0"
                className="w-28 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900 focus:border-blue-500 focus:outline-hidden focus:ring-4 focus:ring-blue-500/10 disabled:bg-slate-100 disabled:text-slate-600"
              />
            </div>

            <div className="space-y-1 text-right text-xs">
              <div className="text-slate-600">
                Subtotal: <span className="font-semibold text-slate-900">{formatInr(numericTotal)}</span>
              </div>
              {parsedGstPercent > 0 && (
                <div className="text-slate-600">
                  GST ({parsedGstPercent}%):{' '}
                  <span className="font-semibold text-slate-900">{formatInr(gstAmount)}</span>
                </div>
              )}
              <div className="pt-1 text-sm font-bold text-slate-900">
                Total: <span className="text-lg">{formatInr(grandTotal)}</span>{' '}
                <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                  {parsedGstPercent > 0 ? `Incl. ${parsedGstPercent}% GST` : 'GST extra'}
                </span>
              </div>
              {gstWarning && !readOnly && <p className="text-amber-800">The terms below say something else about GST.</p>}
            </div>
          </div>
        </div>
      </section>

      {/* 5. Terms & Signature */}
      <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:p-6">
        <h2 className="text-base font-bold text-slate-900">5. Terms &amp; Conditions and Signature</h2>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">
            Commercial Terms &amp; Conditions
          </label>
          <QuotationRichTextField
            label="Commercial Terms & Conditions"
            disabled={readOnly}
            value={termsAndConditions}
            onChange={(html) => {
              setTermsAndConditions(html);
              if (!readOnly) setIsDirty(true);
            }}
            minHeightClass="min-h-[220px]"
          />
          {gstWarning && !readOnly && (
            <div role="alert" className="mt-2 flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 sm:flex-row sm:items-center sm:justify-between">
              <span>{gstWarning}</span>
              {correctedTerms && (
                <button
                  type="button"
                  onClick={() => {
                    setTermsAndConditions(correctedTerms);
                    setIsDirty(true);
                  }}
                  className="shrink-0 rounded-lg border border-amber-300 bg-white px-3 py-1.5 font-semibold text-amber-900 hover:bg-amber-100"
                >
                  Correct the terms
                </button>
              )}
            </div>
          )}
        </div>

        <div>
          <label className="mb-1.5 block text-xs font-semibold text-slate-700">Signature Block</label>
          <QuotationRichTextField
            label="Signature Block"
            disabled={readOnly}
            value={signatureBlock}
            onChange={(html) => {
              setSignatureBlock(html);
              if (!readOnly) setIsDirty(true);
            }}
            minHeightClass="min-h-[110px]"
          />
        </div>
      </section>

      {formError && (
        <div className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
          <span>{formError}</span>
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(pendingSaveAction)}
        onClose={() => setPendingSaveAction(null)}
        onConfirm={() => {
          void handleConfirmPendingSaveAction();
        }}
        title="Save Unsaved Changes?"
        message={
          pendingSaveAction === 'mark_sent'
            ? 'You have unsaved changes. Save this quotation before marking it as Sent?'
            : 'You have unsaved changes on this quotation. Save them before continuing?'
        }
        confirmLabel="Save & Continue"
        cancelLabel="Cancel"
        variant="primary"
      />

      <ConfirmDialog
        isOpen={leaveConfirmOpen}
        onClose={() => setLeaveConfirmOpen(false)}
        onConfirm={() => {
          setIsDirty(false);
          setLeaveConfirmOpen(false);
          navigate(baseOwnerPath);
        }}
        title="Leave with Unsaved Changes?"
        message="You have unsaved changes on this quotation. Do you want to discard them and go back?"
        confirmLabel="Discard & Leave"
        cancelLabel="Stay on Form"
        variant="warning"
      />

      <ConfirmDialog
        isOpen={Boolean(pendingOverwrite)}
        onClose={() => setPendingOverwrite(null)}
        onConfirm={() => {
          if (pendingOverwrite) {
            pendingOverwrite.apply();
            setPendingOverwrite(null);
          }
        }}
        title={pendingOverwrite?.title ?? 'Overwrite Edits?'}
        message={pendingOverwrite?.message ?? 'Do you want to overwrite your edits?'}
        confirmLabel={pendingOverwrite?.confirmLabel ?? 'Overwrite'}
        cancelLabel="Keep My Edits"
        variant="warning"
      />
    </form>
    </QuotationRichTextProvider>
  );
};
