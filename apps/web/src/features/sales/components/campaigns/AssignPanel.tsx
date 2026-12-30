import React, { useEffect, useState } from 'react';
import { Save, Users } from 'lucide-react';
import { SectionLoader } from '@/shared/ui/Loader';
import { useAssignCompanies, useCampaignWorkload, useSetTargets } from '../../hooks/useCampaigns';
import { parseApiError } from '../../utils/error';
import { splitChannels, type CampaignChannel, type CampaignTargetValues, type WorkloadRow } from '../../types/campaign.types';
import { CHANNEL_ICON, LoadError, Notice, cardCls, inputCls, linkCls, primaryBtn, secondaryBtn } from './campaign-ui';

interface Props {
  campaignId: number;
  /** Targets are asked only for the channels the campaign uses. */
  campaignType: string;
  disabled?: boolean;
  onShowUnassigned: () => void;
}

type TargetField = Exclude<keyof CampaignTargetValues, 'emp_id'>;
const TARGET: Record<CampaignChannel, { field: TargetField; label: string }> = {
  Calling: { field: 'daily_target', label: 'Calls' },
  Meeting: { field: 'daily_meeting_target', label: 'Meetings' },
  Email: { field: 'daily_email_target', label: 'Emails' },
  WhatsApp: { field: 'daily_whatsapp_target', label: 'WhatsApp' },
};

const key = (empId: number, field: TargetField) => `${empId}:${field}`;
const isValid = (v: string) => /^\d+$/.test(v) && Number(v) <= 1000;

export const AssignPanel: React.FC<Props> = ({ campaignId, campaignType, disabled, onShowUnassigned }) => {
  const { data, isLoading, isError, error, refetch } = useCampaignWorkload(campaignId);
  const setTargets = useSetTargets(campaignId);
  const assign = useAssignCompanies(campaignId);
  /** Only what was typed and not saved yet; everything else shows the saved number. */
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [picked, setPicked] = useState<number[]>([]);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  useEffect(() => setTyped({}), [campaignId]);

  if (isLoading) return <SectionLoader />;
  if (isError || !data) return <LoadError error={error} onRetry={() => refetch()} />;

  const rows = data.workload;
  const unassigned = data.unassigned_companies;
  const columns = splitChannels(campaignType).map((c) => ({ ...TARGET[c], icon: CHANNEL_ICON[c] }));
  const shown = (r: WorkloadRow, f: TargetField) => typed[key(r.emp_id, f)] ?? String(r[f]);
  const changed = rows
    .map((r) => {
      const fields = columns.map((c) => c.field).filter((f) => shown(r, f) !== '' && Number(shown(r, f)) !== r[f]);
      return { row: r, fields };
    })
    .filter((x) => x.fields.length > 0);
  const invalid = Object.values(typed).some((v) => v !== '' && !isValid(v));
  const fail = (e: unknown) => setMessage({ tone: 'error', text: parseApiError(e).message });

  const save = () => {
    setMessage(null);
    const targets = changed.map(({ row, fields }) => ({ emp_id: row.emp_id, ...Object.fromEntries(fields.map((f) => [f, Number(shown(row, f))])) }));
    setTargets.mutate(targets, {
      onSuccess: () => {
        setTyped({});
        setMessage({ tone: 'ok', text: 'Daily targets saved.' });
      },
      onError: fail,
    });
  };

  const share = () => {
    setMessage(null);
    assign.mutate(
      { mode: 'equal', emp_ids: picked },
      {
        onSuccess: (r) => {
          setMessage({ tone: 'ok', text: `${r.assigned} ${r.assigned === 1 ? 'company' : 'companies'} shared equally.` });
          setPicked([]);
        },
        onError: fail,
      },
    );
  };

  const togglePick = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  return (
    <div className="space-y-4">
      {message && <Notice tone={message.tone}>{message.text}</Notice>}

      <div className={`${cardCls} flex flex-col gap-3 p-3 sm:flex-row sm:items-center sm:justify-between sm:p-4`}>
        <div>
          <h2 className="text-sm font-semibold text-[#172B4D]">Share companies equally</h2>
          <p className="text-sm text-[#5E6C84]">
            {unassigned > 0 ? (
              <>
                <span className="font-semibold text-[#974F0C]">{unassigned.toLocaleString('en-IN')}</span> {unassigned === 1 ? 'company is' : 'companies are'} not assigned.{' '}
                <button type="button" className={`${linkCls} cursor-pointer`} onClick={onShowUnassigned}>
                  View them
                </button>
                . Tick employees below, then share.
              </>
            ) : (
              'Every company is assigned.'
            )}
          </p>
        </div>
        <button type="button" className={primaryBtn} onClick={share} disabled={disabled || picked.length === 0 || unassigned === 0 || assign.isPending}>
          <Users className="h-4 w-4" />
          {picked.length > 0 && unassigned > 0 ? `Share ${unassigned} between ${picked.length}` : 'Share equally'}
        </button>
      </div>

      <section aria-label="Employees and daily targets" className={cardCls}>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DFE1E6] px-3 py-2.5">
          <h2 className="text-sm font-semibold text-[#172B4D]">Daily targets per employee</h2>
          {invalid && <span role="alert" className="text-sm text-[#BF2600]">Enter whole numbers from 0 to 1000.</span>}
          <button type="button" className={secondaryBtn} onClick={save} disabled={changed.length === 0 || invalid || setTargets.isPending}>
            <Save className="h-4 w-4" /> Save targets{changed.length > 0 ? ` (${changed.length})` : ''}
          </button>
        </div>
        {rows.length === 0 ? (
          <p className="px-3 py-8 text-center text-sm text-[#5E6C84]">No Sales employees found.</p>
        ) : (
          <ul className="divide-y divide-[#EBECF0]">
            {rows.map((r) => (
              <li key={r.emp_id} className="flex flex-col gap-2 px-3 py-2.5 md:flex-row md:items-center md:justify-between">
                <label className="flex min-w-0 cursor-pointer items-center gap-3 max-md:min-h-11">
                  <input type="checkbox" className="h-4 w-4 shrink-0" aria-label={`Share with ${r.name}`} checked={picked.includes(r.emp_id)} onChange={() => togglePick(r.emp_id)} disabled={disabled} />
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-semibold text-[#172B4D]">{r.name}</span>
                    <span className="block text-xs text-[#5E6C84]">{r.assigned} assigned · {r.pending} pending</span>
                  </span>
                </label>
                <div className={`grid gap-2 sm:grid-cols-4 md:flex ${columns.length === 3 ? 'grid-cols-3' : 'grid-cols-2'}`}>
                  {columns.map((c) => {
                    const v = shown(r, c.field);
                    return (
                      <label key={c.field} className="block md:w-24">
                        <span className="mb-0.5 flex items-center gap-1 text-xs text-[#5E6C84]"><c.icon className="h-3 w-3" aria-hidden="true" /> {c.label}</span>
                        <input
                          type="number"
                          inputMode="numeric"
                          min={0}
                          max={1000}
                          className={`${inputCls} ${v !== '' && !isValid(v) ? '!border-[#DE350B]' : ''}`}
                          aria-label={`Daily ${c.label} target of ${r.name}`}
                          value={v}
                          onChange={(e) => setTyped((t) => ({ ...t, [key(r.emp_id, c.field)]: e.target.value }))}
                        />
                      </label>
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
