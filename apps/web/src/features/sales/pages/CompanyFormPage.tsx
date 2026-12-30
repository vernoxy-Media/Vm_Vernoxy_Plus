import React, { useState, useEffect, useCallback } from 'react';
import { useParams, useNavigate, useLocation, Link } from 'react-router-dom';
import { useForm, Controller } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { useQueryClient } from '@tanstack/react-query';
import {
  Building2,
  MapPin,
  Users,
  UserRound,
  Briefcase,
  Globe,
  Save,
  ChevronDown,
  AlertCircle,
  X,
  Phone,
  Mail,
  Link2,
  Factory,
  type LucideIcon,
} from 'lucide-react';
import {
  useSalesCompanyControllerGet,
  useSalesCompanyControllerCreate,
  useSalesCompanyControllerUpdate,
  useSalesCompanyControllerMasters,
  useSalesCompanyControllerDuplicateCheck,
  useSalesContactControllerAdd,
} from '@vernoxy-pulse/api-client';

import { companyFormSchema, CompanyFormValues } from '../schemas/company.schema';
import { DuplicateWarningCard } from '../components/companies/DuplicateWarningCard';
import { DuplicateMergeModal } from '../components/companies/DuplicateMergeModal';
import { ExtraContactsEditor, type ExtraContact } from '../components/companies/ExtraContactsEditor';
import { AddressesEditor } from '../components/companies/AddressesEditor';
import { addressApi, companyAddressesKey, useCompanyAddresses } from '../hooks/useCompanyAddresses';
import {
  addressRowError,
  bodyOf,
  planAddressChanges,
  rowFromAddress,
  type AddressRow,
  type CompanyAddress,
} from '../utils/company-addresses';
import { useDebounce } from '../hooks/useDebounce';
import { industryOfNature, natureFitsIndustry, naturesFor } from '../utils/nature-options';
import { citiesFor, countryOfState, stateOfCity, statesFor } from '../utils/location-options';
import { parseApiError } from '../utils/error';
import { formatCurrencyINR } from '../utils/formatters';
import { companiesListUrl } from '../utils/companies-list-url';
import { SuggestInput, SearchSelect, type SearchSelectOption } from '@/shared/ui';
import type {
  SalesCompanyDetailResponse,
  SalesMastersResponse,
  DuplicateMatchItem,
} from '../types/sales.types';
import { Spinner } from '@/shared/ui/Loader';

const FIELD_LABELS: Partial<Record<keyof CompanyFormValues, string>> = {
  name: 'Company name',
  no_of_branches: 'No. of branches',
  no_of_plants: 'No. of plants',
  full_address: 'Full address',
  city: 'City',
  state: 'State',
  country: 'Country',
  pin: 'PIN code',
  google_maps_url: 'Google Maps link',
  gidc_name: 'GIDC name',
  gidc_area_phase: 'GIDC area / phase',
  nature_of_business: 'Nature of business',
  industry: 'Industry',
  estimated_employees: 'Employees',
  estimated_turnover: 'Turnover',
  year_established: 'Year established',
  website: 'Website',
  website_quality: 'Website quality',
  contact_name: 'Contact person',
  contact_designation: 'Designation',
  contact_mobile: 'Mobile',
  contact_email: 'Email',
  linkedin_url: 'LinkedIn',
  instagram_url: 'Instagram',
  facebook_url: 'Facebook',
  youtube_url: 'YouTube',
  google_business_profile_url: 'Google Business Profile',
};

type SectionId = 'basic' | 'business' | 'location' | 'contacts' | 'online';

const SECTION_FIELDS: Record<SectionId, string[]> = {
  basic: [
    'name',
    'full_address',
    'city',
    'state',
    'country',
    'pin',
    'contact_name',
    'contact_designation',
    'contact_mobile',
    'contact_email',
  ],
  business: [
    'year_established',
    'no_of_branches',
    'no_of_plants',
    'estimated_employees',
    'estimated_turnover',
    'industry',
    'nature_of_business',
    'products_services',
    'existing_major_clients',
  ],
  location: ['google_maps_url', 'is_gidc', 'gidc_name', 'gidc_area_phase'],
  contacts: [],
  online: ['website', 'website_quality', 'developed_by', 'linkedin_url', 'google_business_profile_url', 'instagram_url', 'facebook_url', 'youtube_url'],
};

const SECTION_ORDER: SectionId[] = ['basic', 'business', 'location', 'contacts', 'online'];

const sectionOf = (field: string): SectionId => SECTION_ORDER.find((sid) => SECTION_FIELDS[sid].includes(field)) ?? 'basic';

/** "≈ ₹2.5 Cr" / "≈ ₹18 Lakh" under the raw rupee figure, so a missing zero is easy to spot. */
const compactINR = (raw: unknown): string | null => {
  const n = Number(raw);
  if (raw === null || raw === undefined || raw === '' || !Number.isFinite(n) || n <= 0) return null;
  const trim = (v: number) => v.toFixed(2).replace(/\.?0+$/, '');
  if (n >= 1e7) return `≈ ₹${trim(n / 1e7)} Cr`;
  if (n >= 1e5) return `≈ ₹${trim(n / 1e5)} Lakh`;
  return formatCurrencyINR(n);
};

const inputCls = (invalid?: boolean, extra = '') =>
  `h-11 w-full rounded-lg border bg-white px-3.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-2xs transition focus:outline-hidden focus:ring-4 ${
    invalid
      ? 'border-red-300 focus:border-red-500 focus:ring-red-100'
      : 'border-slate-300 hover:border-slate-400 focus:border-primary focus:ring-primary/15'
  } ${extra}`;

const textareaCls = (invalid?: boolean) => inputCls(invalid, 'h-auto min-h-[76px] py-2.5 resize-y');

const Field: React.FC<{
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  hint?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}> = ({ id, label, required, error, hint, className = '', children }) => (
  <div className={`min-w-0 ${className}`}>
    <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium text-slate-700">
      {label}
      {required && <span className="ml-0.5 text-red-500">*</span>}
    </label>
    {children}
    {error ? (
      <p className="mt-1.5 flex items-center gap-1 text-xs font-medium text-red-600">
        <AlertCircle className="h-3.5 w-3.5 shrink-0" />
        {error}
      </p>
    ) : hint ? (
      <p className="mt-1.5 text-xs text-slate-400">{hint}</p>
    ) : null}
  </div>
);

/** An input with an icon inside its left edge (give the input pl-10). */
const WithIcon: React.FC<{ Icon: LucideIcon; children: React.ReactNode }> = ({ Icon, children }) => (
  <div className="relative">
    <Icon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
    {children}
  </div>
);

const SubHeading: React.FC<{ Icon: LucideIcon; title: string; note?: string }> = ({ Icon, title, note }) => (
  <div className="flex items-center gap-2">
    <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden />
    <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">{title}</h4>
    {note && <span className="hidden text-xs text-slate-400 sm:inline">· {note}</span>}
    <span className="ml-1 h-px flex-1 bg-slate-100" />
  </div>
);

const TONES = {
  primary: 'bg-primary/10 text-primary',
  violet: 'bg-violet-50 text-violet-600',
  emerald: 'bg-emerald-50 text-emerald-600',
  amber: 'bg-amber-50 text-amber-600',
  sky: 'bg-sky-50 text-sky-600',
} as const;

const Section: React.FC<{
  id: SectionId;
  title: string;
  description: string;
  Icon: LucideIcon;
  tone: keyof typeof TONES;
  optional?: boolean;
  open: boolean;
  onToggle: () => void;
  filled: number;
  hasError: boolean;
  children: React.ReactNode;
}> = ({ id, title, description, Icon, tone, optional, open, onToggle, filled, hasError, children }) => (
  <section
    id={`company-section-${id}`}
    className={`scroll-mt-4 overflow-hidden rounded-2xl border bg-white transition-shadow ${
      hasError ? 'border-red-200 ring-1 ring-red-100' : open ? 'border-slate-200 shadow-sm' : 'border-slate-200 shadow-2xs hover:border-slate-300'
    }`}
  >
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      aria-controls={`company-section-${id}-body`}
      className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-slate-50/60 sm:gap-4 sm:px-5 sm:py-4"
    >
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${TONES[tone]}`}>
        <Icon className="h-5 w-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[15px] font-semibold text-slate-900 sm:text-base">{title}</span>
          {optional ? (
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-500">Optional</span>
          ) : (
            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary">Required</span>
          )}
          {hasError ? (
            <span className="rounded-full bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-600">Needs attention</span>
          ) : filled > 0 ? (
            <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">{filled} filled</span>
          ) : null}
        </span>
        <span className="mt-0.5 block truncate text-xs text-slate-500 sm:text-[13px]">{description}</span>
      </span>
      <ChevronDown className={`h-5 w-5 shrink-0 text-slate-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
    </button>
    <div id={`company-section-${id}-body`} hidden={!open} className="space-y-5 border-t border-slate-100 px-4 pb-5 pt-4 sm:px-5">
      {children}
    </div>
  </section>
);

export const CompanyFormPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const isEditMode = Boolean(id);
  const companyId = id ? Number(id) : null;
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();

  const [formError, setFormError] = useState<string | null>(null);
  const [duplicateMatches, setDuplicateMatches] = useState<DuplicateMatchItem[]>([]);
  const [duplicateCanEdit, setDuplicateCanEdit] = useState(true);
  const [duplicateModalOpen, setDuplicateModalOpen] = useState(false);
  const [confirmDuplicate, setConfirmDuplicate] = useState(false);
  const [openSections, setOpenSections] = useState<Set<SectionId>>(() => new Set<SectionId>(['basic', 'business']));
  const [extraContacts, setExtraContacts] = useState<ExtraContact[]>([]);
  const [extraErrors, setExtraErrors] = useState<Record<number, string>>({});
  const [savedCompanyId, setSavedCompanyId] = useState<number | null>(null);
  // Other addresses (branches, plants...): the rows on screen, and what is saved on the server
  const [addresses, setAddresses] = useState<AddressRow[]>([]);
  const [savedAddresses, setSavedAddresses] = useState<CompanyAddress[]>([]);
  const [addressErrors, setAddressErrors] = useState<Record<number, string>>({});

  const toggleSection = (sid: SectionId) =>
    setOpenSections((prev) => {
      const next = new Set(prev);
      if (next.has(sid)) next.delete(sid);
      else next.add(sid);
      return next;
    });

  /** Opens a section and (optionally) scrolls to it, e.g. the first one with an error. */
  const reveal = useCallback((sid: SectionId, scroll = true) => {
    setOpenSections((prev) => (prev.has(sid) ? prev : new Set(prev).add(sid)));
    if (scroll) {
      requestAnimationFrame(() =>
        document.getElementById(`company-section-${sid}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
      );
    }
  }, []);

  // Fetch masters
  const { data: mastersRaw } = useSalesCompanyControllerMasters();
  const masters: SalesMastersResponse = (
    (mastersRaw as unknown as { data?: SalesMastersResponse })?.data ??
    (mastersRaw as unknown as SalesMastersResponse) ?? {
      industries: [],
      nature_of_business: [],
      designation: [],
      gidc_names: [],
      gidc_areas: [],
      gidc_area_map: {},
      gidc_common_areas: [],
      website_quality: [],
      lead_source: [],
      service_fit: [],
      states: [],
      countries: [],
      cities: [],
    }
  );

  // Fetch company in edit mode
  const { data: companyDetailRaw, isLoading: isLoadingCompany } = useSalesCompanyControllerGet(
    companyId ?? 0,
    {
      query: {
        enabled: Boolean(isEditMode && companyId),
      },
    },
  );

  const existingCompany: SalesCompanyDetailResponse | null = (
    (companyDetailRaw as unknown as { data?: SalesCompanyDetailResponse })?.data ??
    (companyDetailRaw as unknown as SalesCompanyDetailResponse) ??
    null
  );

  // Edit mode: load the company's other addresses once
  const { data: loadedAddresses } = useCompanyAddresses(companyId ?? undefined, isEditMode);
  const addressesLoaded = React.useRef(false);
  useEffect(() => {
    if (!loadedAddresses || addressesLoaded.current) return;
    addressesLoaded.current = true;
    setSavedAddresses(loadedAddresses);
    setAddresses(loadedAddresses.map(rowFromAddress));
  }, [loadedAddresses]);
  const addressPlan = React.useMemo(() => planAddressChanges(addresses, savedAddresses), [addresses, savedAddresses]);
  const addressesChanged = addressPlan.create.length + addressPlan.update.length + addressPlan.remove.length > 0;

  const {
    register,
    handleSubmit,
    control,
    watch,
    reset,
    setError,
    setValue,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<CompanyFormValues>({
    resolver: zodResolver(companyFormSchema),
    defaultValues: {
      name: '',
      year_established: null,
      estimated_turnover: null,
      estimated_employees: null,
      no_of_branches: null,
      no_of_plants: null,
      full_address: '',
      city: '',
      state: '',
      pin: '',
      country: 'India',
      google_maps_url: '',
      is_gidc: false,
      gidc_name: '',
      gidc_area_phase: '',
      industry: '',
      nature_of_business: '',
      products_services: '',
      existing_major_clients: '',
      brochure_url: '',
      website: '',
      website_quality: '',
      developed_by: '',
      linkedin_url: '',
      instagram_url: '',
      facebook_url: '',
      youtube_url: '',
      google_business_profile_url: '',
      contact_name: '',
      contact_designation: '',
      contact_email: '',
      contact_mobile: '',
    },
  });

  // Populate form in edit mode
  useEffect(() => {
    if (isEditMode && existingCompany) {
      const f = existingCompany.fields || {};
      const primaryContact = existingCompany.contacts?.find((c) => c.is_primary) || existingCompany.contacts?.[0];

      reset({
        name: f.name || '',
        year_established: f.year_established ?? null,
        estimated_turnover: f.estimated_turnover ?? null,
        estimated_employees: f.estimated_employees ?? null,
        no_of_branches: f.no_of_branches ?? null,
        no_of_plants: f.no_of_plants ?? null,
        full_address: f.full_address || '',
        city: f.city || '',
        state: f.state || '',
        pin: f.pin || '',
        country: f.country || 'India',
        google_maps_url: f.google_maps_url || '',
        is_gidc: Boolean(f.is_gidc),
        gidc_name: f.gidc_name || '',
        gidc_area_phase: f.gidc_area_phase || '',
        industry: f.industry || existingCompany.industry?.name || '',
        nature_of_business: f.nature_of_business || '',
        products_services: f.products_services || '',
        existing_major_clients: f.existing_major_clients || '',
        brochure_url: existingCompany.brochure_url || '',
        website: f.website || '',
        website_quality: f.website_quality || '',
        developed_by: f.developed_by || '',
        linkedin_url: f.linkedin_url || '',
        instagram_url: f.instagram_url || '',
        facebook_url: f.facebook_url || '',
        youtube_url: f.youtube_url || '',
        google_business_profile_url: f.google_business_profile_url || '',
        contact_name: primaryContact?.name || '',
        contact_designation: primaryContact?.designation || '',
        contact_email: primaryContact?.email || '',
        contact_mobile: primaryContact?.mobile || '',
      });
    }
  }, [isEditMode, existingCompany, reset]);

  // Watch fields for live duplicate check (in create mode)
  const watchName = watch('name');
  const watchCity = watch('city');
  const watchState = watch('state');
  const watchCountry = watch('country');
  const watchIndustry = watch('industry');
  const watchNature = watch('nature_of_business');
  // Contacts the company has besides the one shown in the primary fields (edit mode)
  const shownContact = existingCompany?.contacts?.find((c) => c.is_primary) || existingCompany?.contacts?.[0];
  const otherContacts = (existingCompany?.contacts ?? []).filter((c) => c !== shownContact);
  const watchMobile = watch('contact_mobile');
  const watchEmail = watch('contact_email');
  const watchIsGidc = watch('is_gidc');
  const watchGidcName = watch('gidc_name');
  const watchTurnover = watch('estimated_turnover');
  const allValues = watch();
  // The areas of the chosen GIDC, plus the ones that apply to every GIDC. With no GIDC named yet, every area.
  const areaOptions = React.useMemo(() => {
    const map = masters.gidc_area_map ?? {};
    const common = masters.gidc_common_areas ?? [];
    const chosen = (watchGidcName ?? '').trim();
    if (!chosen) return masters.gidc_areas ?? [];
    return [...(map[chosen] ?? []), ...common.filter((a) => !(map[chosen] ?? []).includes(a))];
  }, [masters, watchGidcName]);

  // Country > State > City: each list shows what belongs to the choice above it (Master Data links them)
  // Nature of Business follows the Industry (Master Data > Nature of Business)
  const natureOptions = React.useMemo(() => naturesFor(masters, watchIndustry, watchNature), [masters, watchIndustry, watchNature]);
  const onIndustryPicked = (industry: string) => {
    if (watchNature && !natureFitsIndustry(masters, watchNature, industry)) setValue('nature_of_business', '', { shouldDirty: true });
  };
  const onNaturePicked = (nature: string) => {
    const industry = industryOfNature(masters, nature);
    if (industry && !watchIndustry) setValue('industry', industry, { shouldDirty: true });
  };

  const stateOptions = React.useMemo(() => statesFor(masters, watchCountry, watchState), [masters, watchCountry, watchState]);
  const cityOptions = React.useMemo(() => citiesFor(masters, watchState, watchCity), [masters, watchState, watchCity]);
  const countryOptions = React.useMemo(() => {
    const list = masters.countries ?? [];
    const current = (watchCountry ?? '').trim();
    return current && !list.includes(current) ? [current, ...list] : list;
  }, [masters, watchCountry]);
  const onCountryChange = (country: string) => {
    // A state or city that does not belong to the new country is cleared
    if (watchState && !statesFor(masters, country).includes(watchState)) {
      setValue('state', '', { shouldDirty: true });
      setValue('city', '', { shouldDirty: true });
    }
  };
  const onStateChange = (state: string) => {
    const country = countryOfState(masters, state);
    if (country) setValue('country', country, { shouldDirty: true });
    if (watchCity && !citiesFor(masters, state).includes(watchCity)) setValue('city', '', { shouldDirty: true });
  };
  const onCityChange = (city: string) => {
    const state = stateOfCity(masters, city);
    if (!state) return;
    setValue('state', state, { shouldDirty: true });
    const country = countryOfState(masters, state);
    if (country) setValue('country', country, { shouldDirty: true });
  };

  const debouncedName = useDebounce(watchName, 400);
  const debouncedCity = useDebounce(watchCity, 400);
  const debouncedMobile = useDebounce(watchMobile, 400);
  const debouncedEmail = useDebounce(watchEmail, 400);

  // Live duplicate query
  const shouldCheckDuplicates =
    !isEditMode &&
    Boolean(
      (debouncedName && debouncedName.trim().length > 2 && debouncedCity) ||
        (debouncedMobile && debouncedMobile.trim().length >= 10) ||
        (debouncedEmail && debouncedEmail.includes('@')),
    );

  const { data: duplicateCheckData } = useSalesCompanyControllerDuplicateCheck(
    {
      name: debouncedName || undefined,
      city: debouncedCity || undefined,
      mobile: debouncedMobile || undefined,
      email: debouncedEmail || undefined,
    },
    {
      query: {
        enabled: shouldCheckDuplicates,
      },
    },
  );

  useEffect(() => {
    if (duplicateCheckData) {
      const result = (
        (duplicateCheckData as unknown as { data?: DuplicateMatchItem[] })?.data ??
        (duplicateCheckData as unknown as DuplicateMatchItem[]) ??
        []
      );
      if (Array.isArray(result) && result.length > 0) {
        setDuplicateMatches(result);
      } else {
        setDuplicateMatches([]);
      }
    }
  }, [duplicateCheckData]);

  // ── Drawer behaviour ──────────────────────────────────────────────
  const hasUnsaved = isDirty || extraContacts.length > 0 || addressesChanged;

  /** Back to where the drawer was opened from (the list or the company page). */
  const close = useCallback(
    (force = false) => {
      if (!force && hasUnsaved && !isSubmitting && !window.confirm('Discard the changes you made to this company?')) return;
      if (location.key !== 'default') navigate(-1);
      else navigate(isEditMode && companyId ? `/sales/companies/${companyId}` : companiesListUrl(), { replace: true });
    },
    [hasUnsaved, isSubmitting, location.key, navigate, isEditMode, companyId],
  );

  // Escape closes; the page behind does not scroll while the drawer is open
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [close]);
  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  // Mutations
  const createMutation = useSalesCompanyControllerCreate();
  const updateMutation = useSalesCompanyControllerUpdate();
  const addContact = useSalesContactControllerAdd();

  /** Adds the extra contacts to a saved company. Returns false (and says why) if one could not be added. */
  const saveExtraContacts = async (targetId: number): Promise<boolean> => {
    const errs: Record<number, string> = {};
    for (let i = 0; i < extraContacts.length; i++) {
      const c = extraContacts[i];
      try {
        await addContact.mutateAsync({
          id: targetId,
          data: {
            name: c.name.trim(),
            designation: c.designation.trim() || undefined,
            mobile: c.mobile.trim() || undefined,
            email: c.email.trim() || undefined,
          },
        });
      } catch (err: unknown) {
        errs[i] = parseApiError(err).message || 'Could not add this contact';
      }
    }
    if (Object.keys(errs).length === 0) return true;
    // Keep only the ones that failed, so nothing is added twice
    const failed = extraContacts.filter((_, i) => errs[i]);
    setExtraContacts(failed);
    reveal('contacts');
    setExtraErrors(Object.fromEntries(Object.values(errs).map((m, n) => [n, m])));
    return false;
  };

  /**
   * Creates, updates and removes the other addresses. Each one that worked is recorded as saved
   * right away, so a retry after a failure never adds the same address twice.
   */
  const saveAddresses = async (targetId: number): Promise<boolean> => {
    const plan = planAddressChanges(addresses, savedAddresses);
    const errs: Record<number, string> = {};
    let saved = [...savedAddresses];
    let rows = [...addresses];
    const fail = (key: number, err: unknown, fallback: string) => {
      errs[key] = parseApiError(err).message || fallback;
    };

    for (const id of plan.remove) {
      try {
        await addressApi.remove(id);
        saved = saved.filter((a) => a.address_id !== id);
      } catch (err) {
        // Put it back on screen so the person sees it was not removed
        const back = savedAddresses.find((a) => a.address_id === id);
        if (back) {
          const row = rowFromAddress(back);
          rows = [...rows, row];
          fail(row.key, err, 'Could not remove this address');
        }
      }
    }
    for (const r of plan.update) {
      try {
        const out = await addressApi.update(r.address_id!, bodyOf(r));
        saved = saved.map((a) => (a.address_id === out.address_id ? out : a));
      } catch (err) {
        fail(r.key, err, 'Could not update this address');
      }
    }
    for (const r of plan.create) {
      try {
        const out = await addressApi.add(targetId, bodyOf(r));
        saved = [...saved, out];
        rows = rows.map((x) => (x.key === r.key ? { ...x, address_id: out.address_id } : x));
      } catch (err) {
        fail(r.key, err, 'Could not add this address');
      }
    }

    setSavedAddresses(saved);
    setAddresses(rows);
    queryClient.invalidateQueries({ queryKey: companyAddressesKey(targetId) });
    if (Object.keys(errs).length === 0) return true;
    setAddressErrors(errs);
    reveal('location');
    return false;
  };

  /** Contacts and addresses go after the company itself. Returns false if any of them failed. */
  const saveExtras = async (targetId: number): Promise<boolean> => {
    const contactsOk = extraContacts.length === 0 || (await saveExtraContacts(targetId));
    const addressesOk = !addressesChanged || (await saveAddresses(targetId));
    return contactsOk && addressesOk;
  };

  const onSubmit = async (values: CompanyFormValues) => {
    setFormError(null);
    setExtraErrors({});
    setAddressErrors({});

    // A contact row needs a name (the rest is optional)
    const missing: Record<number, string> = {};
    extraContacts.forEach((c, i) => {
      if (!c.name.trim()) missing[i] = 'Enter a name for this contact, or remove it.';
    });
    // An address row needs a type and a street address or city
    const badAddresses: Record<number, string> = {};
    addresses.forEach((r) => {
      const msg = addressRowError(r);
      if (msg) badAddresses[r.key] = msg;
    });
    if (Object.keys(missing).length > 0 || Object.keys(badAddresses).length > 0) {
      setExtraErrors(missing);
      setAddressErrors(badAddresses);
      if (Object.keys(badAddresses).length > 0) reveal('location');
      if (Object.keys(missing).length > 0) reveal('contacts', Object.keys(badAddresses).length === 0);
      setFormError('Please fix the fields marked in red.');
      return;
    }

    // The company was already created and only some contacts / addresses failed: retry just those, never create it twice
    if (!isEditMode && savedCompanyId) {
      if (await saveExtras(savedCompanyId)) navigate(`/sales/companies/${savedCompanyId}`, { replace: true });
      else setFormError('Some contacts or addresses still could not be saved. Fix them, or open the company.');
      return;
    }

    try {
      const companyPayload = {
        name: values.name.trim(),
        year_established: values.year_established ?? undefined,
        estimated_turnover: values.estimated_turnover ?? undefined,
        estimated_employees: values.estimated_employees ?? undefined,
        no_of_branches: values.no_of_branches ?? undefined,
        no_of_plants: values.no_of_plants ?? undefined,
        full_address: values.full_address || undefined,
        city: values.city || undefined,
        state: values.state || undefined,
        pin: values.pin || undefined,
        country: values.country || 'India',
        google_maps_url: values.google_maps_url || undefined,
        is_gidc: values.is_gidc,
        gidc_name: values.is_gidc ? values.gidc_name || undefined : undefined,
        gidc_area_phase: values.is_gidc ? values.gidc_area_phase || undefined : undefined,
        industry: values.industry || undefined,
        nature_of_business: values.nature_of_business || undefined,
        products_services: values.products_services || undefined,
        existing_major_clients: values.existing_major_clients || undefined,
        website: values.website || undefined,
        website_quality: values.website_quality || undefined,
        developed_by: values.developed_by || undefined,
        linkedin_url: values.linkedin_url || undefined,
        instagram_url: values.instagram_url || undefined,
        facebook_url: values.facebook_url || undefined,
        youtube_url: values.youtube_url || undefined,
        google_business_profile_url: values.google_business_profile_url || undefined,
      };

      const contactPayload =
        values.contact_name?.trim() || values.contact_mobile?.trim() || values.contact_email?.trim()
          ? {
              name: values.contact_name.trim() || undefined,
              designation: values.contact_designation.trim() || undefined,
              mobile: values.contact_mobile.trim() || undefined,
              email: values.contact_email.trim() || undefined,
            }
          : undefined;

      if (isEditMode && companyId) {
        await updateMutation.mutateAsync({
          id: companyId,
          data: {
            company: companyPayload,
            contact: contactPayload,
            confirm_duplicate: confirmDuplicate,
          },
        });
        const extrasSaved = await saveExtras(companyId);
        queryClient.invalidateQueries({ queryKey: ['/api/v1/sales/companies'] });
        queryClient.invalidateQueries({ queryKey: [`/api/v1/sales/companies/${companyId}`] });
        if (!extrasSaved) {
          setSavedCompanyId(companyId);
          setFormError('The company is saved, but some contacts or addresses could not be saved. Fix them below, or open the company.');
          return;
        }
        navigate(`/sales/companies/${companyId}`, { replace: true });
      } else {
        const response = await createMutation.mutateAsync({
          data: {
            company: companyPayload,
            contact: contactPayload,
            confirm_duplicate: confirmDuplicate,
          },
        });
        queryClient.invalidateQueries({ queryKey: ['/api/v1/sales/companies'] });
        const createdId = (response as unknown as { company_id?: number })?.company_id;
        if (createdId && (extraContacts.length > 0 || addressesChanged)) {
          const extrasSaved = await saveExtras(createdId);
          if (!extrasSaved) {
            setSavedCompanyId(createdId);
            setFormError('The company is saved, but some contacts or addresses could not be saved. Fix them below, or open the company.');
            return;
          }
        }
        if (createdId) {
          navigate(`/sales/companies/${createdId}`, { replace: true });
        } else {
          navigate(companiesListUrl(), { replace: true });
        }
      }
    } catch (err: unknown) {
      const parsed = parseApiError(err);
      if (parsed.code === 'DUPLICATE_COMPANY' && parsed.matches && parsed.matches.length > 0) {
        setDuplicateMatches(parsed.matches);
        setDuplicateCanEdit(parsed.canEdit ?? true);
        if (!isEditMode) {
          setDuplicateModalOpen(true);
        } else {
          setFormError(parsed.message || 'Potential duplicate company detected.');
          document.getElementById('company-form-body')?.scrollTo({ top: 0, behavior: 'smooth' });
        }
      } else if (parsed.errors && parsed.errors.length > 0) {
        const formField = (field: string): keyof CompanyFormValues => {
          const key = field.startsWith('contact.') ? `contact_${field.slice('contact.'.length)}` : field;
          return key as keyof CompanyFormValues;
        };
        const seen = new Set<string>();
        const lines: string[] = [];
        parsed.errors.forEach((errItem) => {
          if (!errItem.field) return;
          const key = formField(errItem.field);
          reveal(sectionOf(key), seen.size === 0);
          setError(key, { message: errItem.message }, { shouldFocus: seen.size === 0 });
          seen.add(key);
          lines.push(`${FIELD_LABELS[key] ?? errItem.field}: ${errItem.message}`);
        });
        setFormError(lines.length > 0 ? lines.join('\n') : parsed.message || 'Please fix the fields marked in red.');
      } else {
        setFormError(parsed.message || 'Failed to save company record. Please try again.');
      }
    }
  };

  const handleConfirmAnyway = () => {
    setConfirmDuplicate(true);
    handleSubmit(onSubmit)();
  };

  const handleMergeDuplicate = async (mode: 'update_all' | 'add_new_only', targetCompanyId: number) => {
    const values = allValues;
    setFormError(null);
    try {
      const companyPayload = {
        name: values.name.trim(),
        no_of_branches: values.no_of_branches ?? undefined,
        no_of_plants: values.no_of_plants ?? undefined,
        full_address: values.full_address.trim() || undefined,
        city: values.city.trim() || undefined,
        state: values.state.trim() || undefined,
        country: values.country.trim() || undefined,
        pin: values.pin.trim() || undefined,
        google_maps_url: values.google_maps_url.trim() || undefined,
        is_gidc: values.is_gidc,
        gidc_name: values.is_gidc ? values.gidc_name.trim() || undefined : undefined,
        gidc_area_phase: values.is_gidc ? values.gidc_area_phase.trim() || undefined : undefined,
        nature_of_business: values.nature_of_business.trim() || undefined,
        industry: values.industry.trim() || undefined,
        products_services: values.products_services.trim() || undefined,
        estimated_employees: values.estimated_employees ?? undefined,
        estimated_turnover: values.estimated_turnover ?? undefined,
        year_established: values.year_established ?? undefined,
        existing_major_clients: values.existing_major_clients.trim() || undefined,
        website: values.website.trim() || undefined,
        website_quality: values.website_quality.trim() || undefined,
        developed_by: values.developed_by.trim() || undefined,
        linkedin_url: values.linkedin_url.trim() || undefined,
        instagram_url: values.instagram_url.trim() || undefined,
        facebook_url: values.facebook_url.trim() || undefined,
        youtube_url: values.youtube_url.trim() || undefined,
        google_business_profile_url: values.google_business_profile_url.trim() || undefined,
      };
      const contactPayload =
        values.contact_name?.trim() || values.contact_mobile?.trim() || values.contact_email?.trim()
          ? {
              name: values.contact_name.trim() || undefined,
              designation: values.contact_designation.trim() || undefined,
              mobile: values.contact_mobile.trim() || undefined,
              email: values.contact_email.trim() || undefined,
            }
          : undefined;
      await createMutation.mutateAsync({
        data: {
          company: companyPayload,
          contact: contactPayload,
          extra_contacts: extraContacts
            .filter((c) => c.name.trim() || c.mobile.trim() || c.email.trim())
            .map((c) => ({
              name: c.name.trim() || undefined,
              designation: c.designation.trim() || undefined,
              mobile: c.mobile.trim() || undefined,
              email: c.email.trim() || undefined,
            })),
          merge_mode: mode,
          target_company_id: targetCompanyId,
        } as never,
      });
      setDuplicateModalOpen(false);
      setDuplicateMatches([]);
      queryClient.invalidateQueries({ queryKey: ['/api/v1/sales/companies'] });
      queryClient.invalidateQueries({ queryKey: [`/api/v1/sales/companies/${targetCompanyId}`] });
      navigate(`/sales/companies/${targetCompanyId}`, { replace: true });
    } catch (err: unknown) {
      const parsed = parseApiError(err);
      setDuplicateModalOpen(false);
      setFormError(parsed.message || 'Failed to update existing company.');
    }
  };

  // ── Per-section state for the accordion headers ───────────────────
  const errorKeys = Object.keys(errors);
  const sectionHasError = (sid: SectionId) =>
    errorKeys.some((k) => sectionOf(k) === sid) ||
    (sid === 'contacts' && Object.keys(extraErrors).length > 0) ||
    (sid === 'location' && Object.keys(addressErrors).length > 0);
  const filledIn = (sid: SectionId) => {
    if (sid === 'contacts') return extraContacts.length + otherContacts.length;
    const vals = allValues as unknown as Record<string, unknown>;
    const extra = sid === 'location' ? addresses.length : 0;
    return extra + SECTION_FIELDS[sid].filter((f) => {
      if (f === 'country') return false; // always defaulted
      const v = vals[f];
      if (typeof v === 'boolean') return v;
      return v !== null && v !== undefined && String(v).trim() !== '';
    }).length;
  };
  const sectionProps = (sid: SectionId) => ({
    id: sid,
    open: openSections.has(sid),
    onToggle: () => toggleSection(sid),
    filled: filledIn(sid),
    hasError: sectionHasError(sid),
  });

  /** A styled dropdown with search, bound to the form. */
  const selectField = (
    name: 'city' | 'state' | 'country' | 'industry' | 'nature_of_business' | 'website_quality',
    options: SearchSelectOption[],
    placeholder: string,
    searchPlaceholder: string,
    { onPick, clearable = true }: { onPick?: (v: string) => void; clearable?: boolean } = {},
  ) => (
    <Controller
      name={name}
      control={control}
      render={({ field }) => (
        <SearchSelect
          id={`company-${name}`}
          ref={field.ref}
          name={field.name}
          value={field.value}
          onChange={(v) => {
            field.onChange(v);
            onPick?.(v);
          }}
          onBlur={field.onBlur}
          options={options}
          placeholder={placeholder}
          searchPlaceholder={searchPlaceholder}
          clearable={clearable}
          invalid={Boolean(errors[name])}
          buttonClassName={inputCls(Boolean(errors[name]))}
        />
      )}
    />
  );

  /** A dropdown when Master Data has options, otherwise free text (keeps the old behaviour). */
  const locationInput = (
    name: 'city' | 'state' | 'country',
    options: string[],
    onPick: (v: string) => void,
    placeholder: string,
    emptyLabel?: string,
  ) =>
    options.length > 0 ? (
      selectField(name, options, emptyLabel ?? placeholder, `Search ${name}…`, { onPick, clearable: name !== 'country' })
    ) : (
      <input
        id={`company-${name}`}
        type="text"
        {...register(name)}
        aria-invalid={errors[name] ? true : undefined}
        placeholder={placeholder}
        className={inputCls(Boolean(errors[name]))}
      />
    );

  const numberField = (
    name: 'year_established' | 'no_of_branches' | 'no_of_plants' | 'estimated_employees',
    label: string,
    placeholder: string,
    extra: React.InputHTMLAttributes<HTMLInputElement> = {},
  ) => (
    <Field id={`company-${name}`} label={label} error={errors[name]?.message}>
      <input
        id={`company-${name}`}
        type="number"
        inputMode="numeric"
        min={0}
        {...extra}
        {...register(name)}
        aria-invalid={errors[name] ? true : undefined}
        placeholder={placeholder}
        className={inputCls(Boolean(errors[name]))}
      />
    </Field>
  );

  const urlField = (
    name: 'website' | 'linkedin_url' | 'google_business_profile_url' | 'instagram_url' | 'facebook_url' | 'youtube_url' | 'google_maps_url',
    label: string,
    placeholder: string,
    className = '',
  ) => (
    <Field id={`company-${name}`} label={label} error={errors[name]?.message} className={className}>
      <WithIcon Icon={Link2}>
        <input
          id={`company-${name}`}
          type="url"
          inputMode="url"
          {...register(name)}
          aria-invalid={errors[name] ? true : undefined}
          placeholder={placeholder}
          className={inputCls(Boolean(errors[name]), 'pl-10')}
        />
      </WithIcon>
    </Field>
  );

  const turnoverHint = compactINR(watchTurnover);
  const busy = isEditMode && isLoadingCompany;

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-labelledby="company-form-title">
      {/* Backdrop */}
      <div
        className="absolute inset-0 bg-slate-900/40 backdrop-blur-[2px] animate-in fade-in duration-200"
        onClick={() => close()}
        aria-hidden
      />

      <form
        onSubmit={handleSubmit(onSubmit, (invalid) => {
          const keys = Object.keys(invalid);
          keys.forEach((k, i) => reveal(sectionOf(k), i === 0));
          setFormError('Please fix the fields marked in red.');
        })}
        noValidate
        className="relative flex h-full w-full flex-col bg-white shadow-2xl animate-in slide-in-from-right duration-300 sm:max-w-2xl sm:rounded-l-2xl sm:border-l sm:border-slate-200"
      >
        {/* Header */}
        <header className="flex items-start gap-3 border-b border-slate-200 px-4 py-4 sm:gap-4 sm:px-6 sm:py-5">
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary sm:h-12 sm:w-12">
            <Building2 className="h-5 w-5 sm:h-6 sm:w-6" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 id="company-form-title" className="truncate text-lg font-bold tracking-tight text-slate-900 sm:text-xl">
              {isEditMode ? 'Edit Company' : 'Add New Company'}
            </h2>
            <p className="mt-0.5 truncate text-[13px] text-slate-500 sm:text-sm">
              {isEditMode ? existingCompany?.fields?.name || 'Update the company profile' : 'Create a new prospect company'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => close()}
            aria-label="Close"
            className="-mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 focus:outline-hidden focus:ring-4 focus:ring-primary/15"
          >
            <X className="h-5 w-5" />
          </button>
        </header>

        {/* Body */}
        <div id="company-form-body" className="flex-1 overflow-y-auto overscroll-contain bg-slate-50/70">
          {busy ? (
            <div className="flex h-full min-h-[300px] flex-col items-center justify-center gap-2">
              <Spinner className="h-8 w-8 text-primary" />
              <p className="text-sm text-slate-500">Loading company details…</p>
            </div>
          ) : (
            <div className="space-y-4 p-4 sm:p-6">
              {formError && (
                <div role="alert" className="flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800 animate-in fade-in duration-200">
                  <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                  <div className="min-w-0">
                    <p className="font-semibold">{savedCompanyId ? 'Company saved, contacts need attention' : 'Unable to save company'}</p>
                    <p className="mt-0.5 whitespace-pre-line text-xs text-red-700">{formError}</p>
                    {savedCompanyId && (
                      <Link to={`/sales/companies/${savedCompanyId}`} replace className="mt-2 inline-block text-xs font-semibold text-red-800 underline">
                        Open the company
                      </Link>
                    )}
                  </div>
                </div>
              )}

              {isEditMode && duplicateMatches.length > 0 && (
                <DuplicateWarningCard matches={duplicateMatches} onConfirmAnyway={handleConfirmAnyway} isSubmitting={isSubmitting} />
              )}

              <DuplicateMergeModal
                isOpen={duplicateModalOpen}
                matches={duplicateMatches}
                canEdit={duplicateCanEdit}
                isSubmitting={isSubmitting}
                onUpdateAll={(id) => handleMergeDuplicate('update_all', id)}
                onAddNewOnly={(id) => handleMergeDuplicate('add_new_only', id)}
                onCancel={() => {
                  setDuplicateModalOpen(false);
                  setDuplicateMatches([]);
                }}
              />

              {/* 1. Basic information */}
              <Section {...sectionProps('basic')} title="Basic Information" description="Company name, where it is, and who to talk to" Icon={Building2} tone="primary">
                <Field id="company-name" label="Company Name" required error={errors.name?.message}>
                  <input
                    id="company-name"
                    type="text"
                    autoFocus={!isEditMode}
                    autoComplete="organization"
                    {...register('name')}
                    aria-invalid={errors.name ? true : undefined}
                    placeholder="e.g. Acme Industrial Technologies Pvt Ltd"
                    className={inputCls(Boolean(errors.name))}
                  />
                </Field>

                <SubHeading Icon={MapPin} title="Primary Location" note="Pick a city and the state fills in" />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field id="company-full_address" label="Street Address" error={errors.full_address?.message} className="sm:col-span-2">
                    <textarea
                      id="company-full_address"
                      rows={2}
                      autoComplete="street-address"
                      {...register('full_address')}
                      aria-invalid={errors.full_address ? true : undefined}
                      placeholder="Plot no, building, street, landmark, area…"
                      className={textareaCls(Boolean(errors.full_address))}
                    />
                  </Field>
                  <Field id="company-city" label="City" error={errors.city?.message}>
                    {locationInput('city', cityOptions, onCityChange, 'e.g. Ahmedabad', 'Select city')}
                  </Field>
                  <Field id="company-state" label="State" error={errors.state?.message}>
                    {locationInput('state', stateOptions, onStateChange, 'e.g. Gujarat', 'Select state')}
                  </Field>
                  <Field id="company-country" label="Country" error={errors.country?.message}>
                    {locationInput('country', countryOptions, onCountryChange, 'India')}
                  </Field>
                  <Field id="company-pin" label="Pincode" error={errors.pin?.message} hint="6-digit PIN code">
                    <input
                      id="company-pin"
                      type="text"
                      inputMode="numeric"
                      autoComplete="postal-code"
                      maxLength={6}
                      {...register('pin')}
                      aria-invalid={errors.pin ? true : undefined}
                      placeholder="e.g. 382445"
                      className={inputCls(Boolean(errors.pin))}
                    />
                  </Field>
                </div>

                <SubHeading Icon={UserRound} title="Primary Contact" note="Sales correspondence goes here" />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field id="company-contact_name" label="Contact Name" error={errors.contact_name?.message}>
                    <input
                      id="company-contact_name"
                      type="text"
                      autoComplete="name"
                      {...register('contact_name')}
                      aria-invalid={errors.contact_name ? true : undefined}
                      placeholder="e.g. Rajesh Shah"
                      className={inputCls(Boolean(errors.contact_name))}
                    />
                  </Field>
                  <Field id="company-contact_designation" label="Designation" error={errors.contact_designation?.message}>
                    <Controller
                      name="contact_designation"
                      control={control}
                      render={({ field }) => (
                        <SuggestInput
                          id="company-contact_designation"
                          ref={field.ref}
                          name={field.name}
                          value={field.value}
                          onChange={field.onChange}
                          onBlur={field.onBlur}
                          options={masters.designation ?? []}
                          aria-invalid={errors.contact_designation ? true : undefined}
                          placeholder="e.g. Managing Director"
                          inputClassName={inputCls(Boolean(errors.contact_designation))}
                        />
                      )}
                    />
                  </Field>
                  <Field id="company-contact_mobile" label="Mobile Number" error={errors.contact_mobile?.message} hint="10-digit Indian mobile number">
                    <WithIcon Icon={Phone}>
                      <input
                        id="company-contact_mobile"
                        type="tel"
                        inputMode="numeric"
                        autoComplete="tel"
                        {...register('contact_mobile')}
                        aria-invalid={errors.contact_mobile ? true : undefined}
                        placeholder="e.g. 9825041236"
                        className={inputCls(Boolean(errors.contact_mobile), 'pl-10')}
                      />
                    </WithIcon>
                  </Field>
                  <Field id="company-contact_email" label="Email Address" error={errors.contact_email?.message}>
                    <WithIcon Icon={Mail}>
                      <input
                        id="company-contact_email"
                        type="email"
                        inputMode="email"
                        autoComplete="email"
                        {...register('contact_email')}
                        aria-invalid={errors.contact_email ? true : undefined}
                        placeholder="e.g. rajesh@acmeind.com"
                        className={inputCls(Boolean(errors.contact_email), 'pl-10')}
                      />
                    </WithIcon>
                  </Field>
                </div>
              </Section>

              {/* 2. Business profile */}
              <Section {...sectionProps('business')} title="Business Profile" description="Size, scale and what the company does" Icon={Briefcase} tone="violet" optional>
                <SubHeading Icon={Factory} title="Size & Scale" />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {numberField('year_established', 'Year Established', 'e.g. 2012', { min: 1800, max: new Date().getFullYear() })}
                  {numberField('no_of_branches', 'Number of Branches', 'e.g. 3')}
                  {numberField('no_of_plants', 'Number of Plants / Factories', 'e.g. 2')}
                  {numberField('estimated_employees', 'Estimated Employees', 'e.g. 150')}
                  <Field
                    id="company-estimated_turnover"
                    label="Annual Turnover (INR)"
                    error={errors.estimated_turnover?.message}
                    hint={turnoverHint ? <span className="font-medium text-emerald-600">{turnoverHint}</span> : 'In rupees, e.g. 2.5 Cr = 25000000'}
                    className="sm:col-span-2"
                  >
                    <div className="relative">
                      <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-medium text-slate-400">₹</span>
                      <input
                        id="company-estimated_turnover"
                        type="number"
                        inputMode="numeric"
                        min={0}
                        {...register('estimated_turnover')}
                        aria-invalid={errors.estimated_turnover ? true : undefined}
                        placeholder="e.g. 25000000"
                        className={inputCls(Boolean(errors.estimated_turnover), 'pl-8')}
                      />
                    </div>
                  </Field>
                </div>

                <SubHeading Icon={Briefcase} title="Industry & Offerings" />
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <Field id="company-industry" label="Industry Sector" error={errors.industry?.message}>
                    {selectField('industry', (masters.industries ?? []).map((ind) => ind.name), 'Select industry…', 'Search industry…', { onPick: onIndustryPicked })}
                  </Field>
                  <Field id="company-nature_of_business" label="Nature of Business" error={errors.nature_of_business?.message}>
                    {selectField('nature_of_business', natureOptions, 'Select nature of business…', 'Search…', { onPick: onNaturePicked })}
                  </Field>
                  <Field id="company-products_services" label="Products & Services Offered" error={errors.products_services?.message} className="sm:col-span-2">
                    <textarea
                      id="company-products_services"
                      rows={2}
                      {...register('products_services')}
                      aria-invalid={errors.products_services ? true : undefined}
                      placeholder="e.g. CNC precision machined components, automotive shafts…"
                      className={textareaCls(Boolean(errors.products_services))}
                    />
                  </Field>
                  <Field id="company-existing_major_clients" label="Customer Segment / Major Clients" error={errors.existing_major_clients?.message} className="sm:col-span-2">
                    <input
                      id="company-existing_major_clients"
                      type="text"
                      {...register('existing_major_clients')}
                      aria-invalid={errors.existing_major_clients ? true : undefined}
                      placeholder="e.g. Tata Motors, L&T, Siemens, Export to Germany"
                      className={inputCls(Boolean(errors.existing_major_clients))}
                    />
                  </Field>
                </div>
              </Section>

              {/* 3. Map & industrial estate (the address itself is in Basic Information) */}
              <Section
                {...sectionProps('location')}
                title="Map, GIDC & Other Addresses"
                description="Map link, GIDC estate, branches and plants"
                Icon={MapPin}
                tone="emerald"
                optional
              >
                <div className="grid grid-cols-1 gap-4">
                  {urlField('google_maps_url', 'Google Maps Link', 'https://maps.google.com/?q=…')}
                </div>

                <div className="rounded-xl border border-slate-200 bg-slate-50/60 p-4">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p id="gidc-label" className="text-sm font-semibold text-slate-900">Located in a GIDC industrial estate?</p>
                      <p className="text-xs text-slate-500">Gujarat Industrial Development Corporation</p>
                    </div>
                    <Controller
                      name="is_gidc"
                      control={control}
                      render={({ field }) => (
                        <button
                          type="button"
                          role="switch"
                          aria-checked={Boolean(field.value)}
                          aria-labelledby="gidc-label"
                          onClick={() => field.onChange(!field.value)}
                          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 focus:outline-hidden focus:ring-4 focus:ring-primary/15 ${
                            field.value ? 'bg-primary' : 'bg-slate-300'
                          }`}
                        >
                          <span
                            className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow-sm transition duration-200 ${
                              field.value ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      )}
                    />
                  </div>

                  {watchIsGidc && (
                    <div className="mt-4 grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 animate-in fade-in duration-150 sm:grid-cols-2">
                      <Field id="company-gidc_name" label="GIDC Name" required error={errors.gidc_name?.message}>
                        <Controller
                          name="gidc_name"
                          control={control}
                          render={({ field }) => (
                            <SuggestInput
                              id="company-gidc_name"
                              ref={field.ref}
                              name={field.name}
                              value={field.value}
                              onChange={(v) => {
                                if (v !== field.value) setValue('gidc_area_phase', '');
                                field.onChange(v);
                              }}
                              onBlur={field.onBlur}
                              options={masters.gidc_names ?? []}
                              aria-invalid={errors.gidc_name ? true : undefined}
                              placeholder="e.g. Vatva, Sanand, Naroda"
                              inputClassName={inputCls(Boolean(errors.gidc_name))}
                            />
                          )}
                        />
                      </Field>
                      <Field id="company-gidc_area_phase" label="GIDC Area / Phase" required error={errors.gidc_area_phase?.message}>
                        <Controller
                          name="gidc_area_phase"
                          control={control}
                          render={({ field }) => (
                            <SuggestInput
                              id="company-gidc_area_phase"
                              ref={field.ref}
                              name={field.name}
                              value={field.value}
                              onChange={field.onChange}
                              onBlur={field.onBlur}
                              options={areaOptions}
                              aria-invalid={errors.gidc_area_phase ? true : undefined}
                              placeholder="e.g. Phase IV, Zone 2"
                              inputClassName={inputCls(Boolean(errors.gidc_area_phase))}
                            />
                          )}
                        />
                      </Field>
                    </div>
                  )}
                </div>

                <AddressesEditor
                  value={addresses}
                  masters={masters}
                  errors={addressErrors}
                  onChange={(next) => {
                    setAddresses(next);
                    // A row's message goes away once that row is edited or removed
                    if (Object.keys(addressErrors).length > 0) {
                      const prevByKey = new Map(addresses.map((r) => [r.key, r]));
                      setAddressErrors((errs) =>
                        Object.fromEntries(Object.entries(errs).filter(([k]) => next.some((r) => r.key === Number(k) && r === prevByKey.get(r.key)))),
                      );
                    }
                  }}
                />
              </Section>

              {/* 4. Other contacts */}
              <Section {...sectionProps('contacts')} title="Other Contacts" description="Anyone else at the company you deal with" Icon={Users} tone="amber" optional>
                <ExtraContactsEditor
                  value={extraContacts}
                  onChange={(next) => {
                    setExtraContacts(next);
                    setExtraErrors({});
                  }}
                  designations={masters.designation ?? []}
                  existing={otherContacts}
                  errors={extraErrors}
                />
              </Section>

              {/* 5. Online */}
              <Section {...sectionProps('online')} title="Online & Digital Presence" description="Website, its quality and social links" Icon={Globe} tone="sky" optional>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  {urlField('website', 'Website URL', 'https://www.example.com', 'sm:col-span-2')}
                  <Field id="company-website_quality" label="Website Quality" error={errors.website_quality?.message}>
                    {selectField('website_quality', masters.website_quality ?? [], 'Select rating…', 'Search…')}
                  </Field>
                  <Field id="company-developed_by" label="Website Developed By" error={errors.developed_by?.message}>
                    <input
                      id="company-developed_by"
                      type="text"
                      {...register('developed_by')}
                      aria-invalid={errors.developed_by ? true : undefined}
                      placeholder="Agency or freelancer name"
                      className={inputCls(Boolean(errors.developed_by))}
                    />
                  </Field>
                  {urlField('linkedin_url', 'LinkedIn', 'https://linkedin.com/company/…')}
                  {urlField('google_business_profile_url', 'Google Business Profile', 'https://g.page/…')}
                  {urlField('instagram_url', 'Instagram', 'https://instagram.com/…')}
                  {urlField('facebook_url', 'Facebook', 'https://facebook.com/…')}
                  {urlField('youtube_url', 'YouTube', 'https://youtube.com/@…', 'sm:col-span-2')}
                </div>
              </Section>
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className="flex items-center gap-3 border-t border-slate-200 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:px-6 sm:py-4">
          <p className="hidden flex-1 text-xs text-slate-500 md:block">
            Only <span className="font-semibold text-slate-700">Company Name</span> is required. Press <kbd className="rounded border border-slate-200 bg-slate-50 px-1 font-sans">Esc</kbd> to close.
          </p>
          <div className="flex flex-1 items-center gap-3 md:flex-none">
            <button
              type="button"
              onClick={() => close()}
              className="h-11 flex-1 rounded-xl border border-slate-300 bg-white px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 focus:outline-hidden focus:ring-4 focus:ring-primary/15 md:flex-none"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting || busy}
              className="inline-flex h-11 flex-[2] items-center justify-center gap-2 rounded-xl bg-primary px-6 text-sm font-semibold text-primary-foreground shadow-md shadow-primary/20 transition hover:bg-primary/90 focus:outline-hidden focus:ring-4 focus:ring-primary/25 disabled:opacity-60 md:flex-none"
            >
              {isSubmitting ? <Spinner className="h-4 w-4" /> : <Save className="h-4 w-4" />}
              {isEditMode ? 'Update Company' : 'Save Company'}
            </button>
          </div>
        </footer>
      </form>
    </div>
  );
};
