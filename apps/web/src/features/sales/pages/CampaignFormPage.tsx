import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft } from 'lucide-react';
import { useCampaign, useCampaignMasters, useCreateCampaign, useUpdateCampaign } from '../hooks/useCampaigns';
import { parseApiError } from '../utils/error';
import { CAMPAIGN_CHANNELS, CAMPAIGN_STATUSES, splitChannels, type CampaignChannel, type CampaignFormValues } from '../types/campaign.types';
import { Spinner } from '@/shared/ui/Loader';
import { CHANNEL_ICON, FieldError, inputCls, labelCls, primaryBtn, secondaryBtn, textareaCls } from '../components/campaigns/campaign-ui';

const ymd = (d: Date) => {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

function blank(): CampaignFormValues {
  const start = new Date();
  const end = new Date();
  end.setDate(end.getDate() + 14);
  return {
    name: '',
    campaign_type: 'Calling',
    target_cities: [],
    target_state: null,
    target_country: null,
    industry_id: null,
    start_date: ymd(start),
    end_date: ymd(end),
    objective: '',
    description: '',
    status: 'Active',
  };
}

/** "Vapi, Valsad" -> ["Vapi", "Valsad"] (no empty names, no repeats). */
function splitCities(text: string): string[] {
  const seen = new Set<string>();
  return text
    .split(',')
    .map((c) => c.trim())
    .filter((c) => {
      const key = c.toLowerCase();
      if (!c || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

const field = (bad?: boolean) => `${inputCls} ${bad ? '!border-[#DE350B]' : ''}`;

/** Create a campaign, or edit one (Admin and campaign managers). */
export const CampaignFormPage: React.FC = () => {
  const { id } = useParams();
  const campaignId = id ? Number(id) : undefined;
  const editing = campaignId !== undefined;
  const navigate = useNavigate();

  const { data: masters } = useCampaignMasters();
  const existing = useCampaign(campaignId);
  const create = useCreateCampaign();
  const update = useUpdateCampaign(campaignId ?? 0);

  const [values, setValues] = useState<CampaignFormValues>(blank);
  const [cityText, setCityText] = useState('');
  const [manager, setManager] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    const c = existing.data && 'campaign' in existing.data ? existing.data.campaign : null;
    if (!c) return;
    setValues({
      name: c.name,
      campaign_type: c.campaign_type,
      target_cities: c.target_cities,
      target_state: c.target_state,
      target_country: c.target_country,
      industry_id: c.industry_id,
      start_date: c.start_date,
      end_date: c.end_date,
      objective: c.objective ?? '',
      description: c.description ?? '',
      status: c.status,
    });
    setCityText(c.target_cities.join(', '));
    setManager(c.manager_emp_id ? String(c.manager_emp_id) : '');
  }, [existing.data]);

  const current = existing.data?.campaign;
  const savedManager = current?.manager_emp_id ? String(current.manager_emp_id) : '';
  const managers = masters?.managers ?? [];
  const canPickManager = managers.length > 0;
  const channels = splitChannels(values.campaign_type);
  const toggleChannel = (c: CampaignChannel) => {
    const next = channels.includes(c) ? channels.filter((x) => x !== c) : [...channels, c];
    set('campaign_type', CAMPAIGN_CHANNELS.filter((x) => next.includes(x)).join(' + '));
  };

  const set = <K extends keyof CampaignFormValues>(key: K, value: CampaignFormValues[K]) => {
    setValues((v) => ({ ...v, [key]: value }));
    setFormError(null);
    setErrors((e) => (e[key as string] ? { ...e, [key as string]: '' } : e));
  };

  const validate = (): Record<string, string> => {
    const e: Record<string, string> = {};
    if (!values.name.trim()) e.name = 'Please fill this field.';
    if (!values.campaign_type) e.campaign_type = 'Choose at least one channel.';
    if (!values.start_date) e.start_date = 'Please fill this field.';
    if (!values.end_date) e.end_date = 'Please fill this field.';
    if (values.start_date && values.end_date && values.end_date < values.start_date) e.end_date = 'The end date cannot be before the start date.';
    return e;
  };

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const next = validate();
    if (Object.keys(next).length > 0) {
      setErrors(next);
      setFormError('Please correct the highlighted fields.');
      return;
    }
    setFormError(null);
    const body: CampaignFormValues = {
      ...values,
      name: values.name.trim(),
      target_cities: splitCities(cityText),
      target_state: values.target_state || null,
      target_country: values.target_country?.trim() || null,
      objective: values.objective?.trim() || null,
      description: values.description?.trim() || null,
    };
    // Sent only when it was changed, so an old manager without the right does not block other edits
    if (canPickManager && manager !== savedManager) body.manager_id = manager ? Number(manager) : null;
    const onError = (err: unknown) => {
      const parsed = parseApiError(err);
      setErrors(parsed.fieldErrors);
      setFormError(Object.keys(parsed.fieldErrors).length > 0 ? 'Please correct the highlighted fields.' : parsed.message);
    };
    if (editing) {
      update.mutate(body, { onSuccess: () => navigate(`/sales/campaigns/${campaignId}`), onError });
    } else {
      create.mutate(body, { onSuccess: (c) => navigate(`/sales/campaigns/${c.campaign_id}`), onError });
    }
  };

  const busy = create.isPending || update.isPending;
  const back = editing ? `/sales/campaigns/${campaignId}` : '/sales/campaigns';

  if (editing && existing.isLoading) {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <Spinner className="h-8 w-8 text-primary" />
      </div>
    );
  }
  if (editing && existing.isError) {
    return (
      <div className="mx-auto max-w-xl py-12 text-center">
        <p role="alert" className="text-sm text-red-600">{parseApiError(existing.error).message}</p>
        <Link to="/sales/campaigns" className={`${secondaryBtn} mt-4`}>
          Back to campaigns
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-3xl space-y-4 pb-12">
      <div className="flex items-center gap-3">
        <Link to={back} aria-label="Back" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[3px] text-[#42526E] transition-colors hover:bg-[#EBECF0] sm:h-9 sm:w-9">
          <ArrowLeft className="h-5 w-5" />
        </Link>
        <div>
          <h1 className="text-xl font-semibold text-[#172B4D] sm:text-2xl">{editing ? 'Edit Campaign' : 'New Campaign'}</h1>
          <p className="mt-0.5 text-sm text-[#5E6C84]">After saving, you choose the companies and share them with your team.</p>
        </div>
      </div>

      {formError && (
        <div role="alert" className="flex items-start gap-3 rounded-[3px] bg-[#FFEBE6] p-3 text-sm text-[#BF2600]">
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
          <p>{formError}</p>
        </div>
      )}

      <section className="space-y-4 rounded-[3px] border border-[#DFE1E6] bg-white p-4 sm:p-6">
        <div>
          <label className={labelCls} htmlFor="cf-name">
            Campaign Name <span className="text-[#BF2600]">*</span>
          </label>
          <input
            id="cf-name"
            className={field(Boolean(errors.name))}
            value={values.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="e.g. Vapi Industrial Outreach – November 2026"
            maxLength={200}
            aria-invalid={Boolean(errors.name)}
          />
          <FieldError message={errors.name} />
        </div>

        <fieldset>
          <legend className={labelCls}>
            Channels <span className="text-[#BF2600]">*</span>
          </legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {CAMPAIGN_CHANNELS.map((c) => {
              const on = channels.includes(c);
              const Icon = CHANNEL_ICON[c];
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleChannel(c)}
                  className={`flex h-11 cursor-pointer items-center justify-center gap-2 rounded-[3px] border-2 text-sm font-medium transition-colors ${
                    on ? 'border-[color:var(--ac-main,#0052CC)] bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-main,#0052CC)]' : 'border-[#DFE1E6] text-[#42526E] hover:bg-[#F4F5F7]'
                  }`}
                >
                  <Icon className="h-4 w-4" /> {c}
                </button>
              );
            })}
          </div>
          <FieldError message={errors.campaign_type} />
        </fieldset>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {canPickManager && (
            <div>
              <label className={labelCls} htmlFor="cf-manager">Campaign Manager</label>
              <select id="cf-manager" className={field(Boolean(errors.manager_id))} value={manager} onChange={(e) => { setManager(e.target.value); setErrors((x) => ({ ...x, manager_id: '' })); }}>
                <option value="">{editing ? 'Who created it' : 'Me'}</option>
                {current?.manager_emp_id && !managers.some((m) => m.emp_id === current.manager_emp_id) && <option value={current.manager_emp_id}>{current.manager_name ?? 'Current manager'}</option>}
                {managers.map((m) => (
                  <option key={m.emp_id} value={m.emp_id}>{m.name}</option>
                ))}
              </select>
              <p className="mt-1 text-xs text-[#5E6C84]">Give more people the right in Sales &gt; Permissions.</p>
              <FieldError message={errors.manager_id} />
            </div>
          )}
          <div>
            <label className={labelCls} htmlFor="cf-status">Campaign Status</label>
            <select id="cf-status" className={field()} value={values.status} onChange={(e) => set('status', e.target.value)}>
              {CAMPAIGN_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <FieldError message={errors.status} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls} htmlFor="cf-city">Target City</label>
            <input
              id="cf-city"
              list="cf-cities"
              className={field(Boolean(errors.target_cities))}
              value={cityText}
              onChange={(e) => {
                setCityText(e.target.value);
                setErrors((x) => (x.target_cities ? { ...x, target_cities: '' } : x));
              }}
              placeholder="e.g. Vapi, Valsad"
            />
            <datalist id="cf-cities">
              {(masters?.cities ?? []).map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <p className="mt-1 text-xs text-[#5E6C84]">Separate several cities with a comma.</p>
            <FieldError message={errors.target_cities} />
          </div>
          <div>
            <label className={labelCls} htmlFor="cf-state">Target State</label>
            <select id="cf-state" className={field()} value={values.target_state ?? ''} onChange={(e) => set('target_state', e.target.value || null)}>
              <option value="">Any state</option>
              {(masters?.states ?? []).map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls} htmlFor="cf-country">Target Country</label>
            <input id="cf-country" list="cf-countries" className={field(Boolean(errors.target_country))} value={values.target_country ?? ''} onChange={(e) => set('target_country', e.target.value)} placeholder="Any country" maxLength={100} />
            <datalist id="cf-countries">
              {(masters?.countries ?? []).map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
            <FieldError message={errors.target_country} />
          </div>
          <div>
            <label className={labelCls} htmlFor="cf-industry">Target Industry</label>
            <select id="cf-industry" className={field(Boolean(errors.industry_id))} value={values.industry_id ?? ''} onChange={(e) => set('industry_id', e.target.value ? Number(e.target.value) : null)}>
              <option value="">Any industry</option>
              {(masters?.industries ?? []).map((i) => (
                <option key={i.industry_id} value={i.industry_id}>{i.name}</option>
              ))}
            </select>
            <FieldError message={errors.industry_id} />
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className={labelCls} htmlFor="cf-start">
              Start Date <span className="text-[#BF2600]">*</span>
            </label>
            <input id="cf-start" type="date" className={field(Boolean(errors.start_date))} value={values.start_date} onChange={(e) => set('start_date', e.target.value)} aria-invalid={Boolean(errors.start_date)} />
            <FieldError message={errors.start_date} />
          </div>
          <div>
            <label className={labelCls} htmlFor="cf-end">
              End Date <span className="text-[#BF2600]">*</span>
            </label>
            <input id="cf-end" type="date" className={field(Boolean(errors.end_date))} value={values.end_date} min={values.start_date || undefined} onChange={(e) => set('end_date', e.target.value)} aria-invalid={Boolean(errors.end_date)} />
            <FieldError message={errors.end_date} />
          </div>
        </div>

        <div>
          <label className={labelCls} htmlFor="cf-objective">Campaign Objective</label>
          <input id="cf-objective" className={field(Boolean(errors.objective))} value={values.objective ?? ''} onChange={(e) => set('objective', e.target.value)} placeholder="e.g. Generate potential ERP enquiries" />
          <FieldError message={errors.objective} />
        </div>

        <div>
          <label className={labelCls} htmlFor="cf-description">Description</label>
          <textarea
            id="cf-description"
            rows={4}
            className={`${textareaCls} resize-y`}
            value={values.description ?? ''}
            onChange={(e) => set('description', e.target.value)}
            placeholder="Anything the team should know about this campaign"
          />
          <FieldError message={errors.description} />
        </div>

        <div className="flex justify-end gap-3 border-t border-[#DFE1E6] pt-4">
          <Link to={back} className={`${secondaryBtn} max-sm:flex-1`}>
            Cancel
          </Link>
          <button
            type="submit"
            disabled={busy}
            className={`${primaryBtn} max-sm:flex-1`}
          >
            {busy && <Spinner className="h-4 w-4" />}
            <span>{editing ? 'Update Campaign' : 'Create Campaign'}</span>
          </button>
        </div>
      </section>
    </form>
  );
};
