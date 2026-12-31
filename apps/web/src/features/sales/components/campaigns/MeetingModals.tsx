import React, { useState } from 'react';
import { Modal } from '../common/Modal';
import { useCampaignFollowUp, useScheduleMeeting, useUpdateMeeting } from '../../hooks/useCampaigns';
import { parseApiError } from '../../utils/error';
import type { CampaignCompany, CampaignContact, CampaignMeeting, MeetingAction, UpdateMeetingValues } from '../../types/campaign.types';
import { FieldError, Notice, fmtDateTime, inputCls, labelCls, localToIso, primaryBtn, secondaryBtn, textareaCls, toLocalInput, tomorrowMorning } from './campaign-ui';

/** Messages under the fields, and one on top when the problem is not about a field. */
function useFormErrors() {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  return {
    errors,
    formError,
    show: setErrors,
    clear: (field: string) => setErrors((e) => (e[field] ? { ...e, [field]: '' } : e)),
    fromApi: (err: unknown) => {
      const parsed = parseApiError(err);
      setErrors(parsed.fieldErrors);
      setFormError(Object.keys(parsed.fieldErrors).length > 0 ? null : parsed.message);
    },
  };
}

const Buttons: React.FC<{ busy: boolean; label: string; onCancel: () => void; onSave: () => void }> = ({ busy, label, onCancel, onSave }) => (
  <div className="flex w-full justify-end gap-2">
    <button type="button" className={`${secondaryBtn} max-sm:flex-1`} onClick={onCancel} disabled={busy}>
      Cancel
    </button>
    <button type="button" className={`${primaryBtn} max-sm:flex-1`} onClick={onSave} disabled={busy}>
      {busy ? 'Saving…' : label}
    </button>
  </div>
);

const Star = () => <span className="text-[#BF2600]">*</span>;

// --------------------------------------------------------- schedule ----

export const ScheduleMeetingModal: React.FC<{
  campaignId: number;
  company: CampaignCompany;
  contacts: CampaignContact[];
  /** Filled for a manager, who may give the meeting to someone else. */
  employees: { emp_id: number; name: string }[];
  onClose: () => void;
}> = ({ campaignId, company, contacts, employees, onClose }) => {
  const save = useScheduleMeeting(campaignId, company.campaign_company_id);
  const f = useFormErrors();
  const [v, setV] = useState({
    title: `Meeting with ${company.company_name}`.slice(0, 200),
    contact_id: String(contacts.find((c) => c.is_primary)?.person_id ?? ''),
    meeting_type: 'Online' as 'Online' | 'Offline',
    meeting_at: tomorrowMorning(),
    place: '',
    assigned_to: String(company.assigned_to ?? ''),
    description: '',
  });
  const online = v.meeting_type === 'Online';
  const placeField = online ? 'meeting_link' : 'location';
  const set = (patch: Partial<typeof v>, field: string) => {
    setV((x) => ({ ...x, ...patch }));
    f.clear(field);
  };

  const submit = () => {
    const at = localToIso(v.meeting_at);
    const next: Record<string, string> = {};
    if (!v.title.trim()) next.title = 'Please fill this field.';
    if (!at) next.meeting_at = 'Pick the date and time.';
    if (!online && !v.place.trim()) next.location = 'Enter where the meeting is.';
    if (!at || Object.keys(next).length > 0) return f.show(next);
    save.mutate(
      {
        title: v.title.trim(),
        contact_id: v.contact_id ? Number(v.contact_id) : null,
        meeting_type: v.meeting_type,
        meeting_at: at,
        location: online ? null : v.place.trim(),
        meeting_link: online ? v.place.trim() || null : null,
        description: v.description.trim() || null,
        ...(employees.length > 0 && v.assigned_to ? { assigned_to: Number(v.assigned_to) } : {}),
      },
      { onSuccess: onClose, onError: f.fromApi },
    );
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title="Schedule meeting"
      subtitle={company.company_name}
      footer={<Buttons busy={save.isPending} label="Schedule meeting" onCancel={onClose} onSave={submit} />}
    >
      {f.formError && <Notice tone="error">{f.formError}</Notice>}
      <div>
        <label className={labelCls} htmlFor="mt-title">Title <Star /></label>
        <input id="mt-title" className={inputCls} maxLength={200} value={v.title} onChange={(e) => set({ title: e.target.value }, 'title')} />
        <FieldError message={f.errors.title} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label className={labelCls} htmlFor="mt-at">Date and time <Star /></label>
          <input id="mt-at" type="datetime-local" className={inputCls} value={v.meeting_at} onChange={(e) => set({ meeting_at: e.target.value }, 'meeting_at')} />
          <FieldError message={f.errors.meeting_at} />
        </div>
        <div>
          <label className={labelCls} htmlFor="mt-contact">Contact person</label>
          <select id="mt-contact" className={inputCls} value={v.contact_id} onChange={(e) => set({ contact_id: e.target.value }, 'contact_id')}>
            <option value="">{company.contact_person ?? 'Not chosen'}</option>
            {contacts.map((c) => (
              <option key={c.person_id} value={c.person_id}>{c.designation ? `${c.name} (${c.designation})` : c.name}</option>
            ))}
          </select>
          <FieldError message={f.errors.contact_id} />
        </div>
      </div>
      <fieldset>
        <legend className={labelCls}>Meeting type</legend>
        <div className="grid grid-cols-2 gap-2">
          {(['Online', 'Offline'] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={v.meeting_type === t}
              onClick={() => set({ meeting_type: t, place: '' }, placeField)}
              className={`h-11 cursor-pointer rounded-[3px] border-2 text-sm font-medium sm:h-9 ${
                v.meeting_type === t ? 'border-[color:var(--ac-main,#0052CC)] bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-main,#0052CC)]' : 'border-[#DFE1E6] text-[#42526E] hover:bg-[#F4F5F7]'
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </fieldset>
      <div>
        <label className={labelCls} htmlFor="mt-place">{online ? 'Meeting link' : <>Location <Star /></>}</label>
        <input
          id="mt-place"
          className={inputCls}
          inputMode={online ? 'url' : undefined}
          placeholder={online ? 'https://meet.google.com/…' : 'e.g. Client office, GIDC Vapi'}
          value={v.place}
          onChange={(e) => set({ place: e.target.value }, placeField)}
        />
        <FieldError message={f.errors[placeField]} />
      </div>
      {employees.length > 0 && (
        <div>
          <label className={labelCls} htmlFor="mt-owner">Who attends</label>
          <select id="mt-owner" className={inputCls} value={v.assigned_to} onChange={(e) => set({ assigned_to: e.target.value }, 'assigned_to')}>
            <option value="">{company.assigned_to === null ? 'Me' : 'The assigned employee'}</option>
            {employees.map((e) => (
              <option key={e.emp_id} value={e.emp_id}>{e.name}</option>
            ))}
          </select>
          <FieldError message={f.errors.assigned_to} />
        </div>
      )}
      <div>
        <label className={labelCls} htmlFor="mt-desc">Agenda</label>
        <textarea id="mt-desc" rows={3} className={textareaCls} value={v.description} onChange={(e) => set({ description: e.target.value }, 'description')} />
        <FieldError message={f.errors.description} />
      </div>
      <p className="text-xs text-[#5E6C84]">The meeting also appears in the Calendar of the person who attends.</p>
    </Modal>
  );
};

// ----------------------------------------------------------- update ----

export const MEETING_ACTION_LABEL: Record<MeetingAction, string> = { complete: 'Complete', reschedule: 'Reschedule', no_show: 'No show', cancel: 'Cancel meeting' };

const UPDATE_TEXT: Record<MeetingAction, { title: string; save: string; field: 'outcome' | 'remarks'; label: string; required: boolean }> = {
  complete: { title: 'Complete meeting', save: 'Mark as completed', field: 'outcome', label: 'What came out of the meeting', required: true },
  reschedule: { title: 'Reschedule meeting', save: 'Reschedule', field: 'remarks', label: 'Reason', required: false },
  no_show: { title: 'Nobody came', save: 'Mark as no show', field: 'remarks', label: 'Remarks', required: false },
  cancel: { title: 'Cancel meeting', save: 'Cancel this meeting', field: 'remarks', label: 'Why is it cancelled', required: true },
};

export const UpdateMeetingModal: React.FC<{ meeting: CampaignMeeting; action: MeetingAction; onClose: () => void }> = ({ meeting, action, onClose }) => {
  const save = useUpdateMeeting();
  const f = useFormErrors();
  const [text, setText] = useState('');
  const [at, setAt] = useState(() => (new Date(meeting.meeting_at).getTime() > Date.now() ? toLocalInput(new Date(meeting.meeting_at)) : tomorrowMorning()));
  const t = UPDATE_TEXT[action];

  const submit = () => {
    const next: Record<string, string> = {};
    if (t.required && !text.trim()) next[t.field] = 'Please fill this field.';
    if (action === 'reschedule' && !localToIso(at)) next.meeting_at = 'Pick the date and time.';
    if (Object.keys(next).length > 0) return f.show(next);
    const values: UpdateMeetingValues = { action };
    if (text.trim()) values[t.field] = text.trim();
    if (action === 'reschedule') values.meeting_at = localToIso(at);
    save.mutate({ meeting, values }, { onSuccess: onClose, onError: f.fromApi });
  };

  return (
    <Modal isOpen onClose={onClose} title={t.title} subtitle={`${meeting.title} · ${fmtDateTime(meeting.meeting_at)}`} footer={<Buttons busy={save.isPending} label={t.save} onCancel={onClose} onSave={submit} />}>
      {f.formError && <Notice tone="error">{f.formError}</Notice>}
      {action === 'reschedule' && (
        <div>
          <label className={labelCls} htmlFor="mu-at">New date and time <Star /></label>
          <input id="mu-at" type="datetime-local" className={inputCls} value={at} onChange={(e) => { setAt(e.target.value); f.clear('meeting_at'); }} />
          <FieldError message={f.errors.meeting_at} />
        </div>
      )}
      <div>
        <label className={labelCls} htmlFor="mu-text">{t.label} {t.required && <Star />}</label>
        <textarea id="mu-text" rows={3} className={textareaCls} value={text} onChange={(e) => { setText(e.target.value); f.clear(t.field); }} />
        <FieldError message={f.errors[t.field]} />
      </div>
    </Modal>
  );
};

// -------------------------------------------------------- follow-up ----

export const FollowUpModal: React.FC<{ campaignId: number; company: CampaignCompany; onClose: () => void }> = ({ campaignId, company, onClose }) => {
  const save = useCampaignFollowUp(campaignId, company.campaign_company_id);
  const f = useFormErrors();
  const [at, setAt] = useState(tomorrowMorning);
  const [note, setNote] = useState('');

  const submit = () => {
    const iso = localToIso(at);
    if (!iso) return f.show({ follow_up_on: 'Pick the date and time.' });
    save.mutate({ action: 'schedule', follow_up_on: iso, note: note.trim() || undefined }, { onSuccess: onClose, onError: f.fromApi });
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={company.next_follow_up_on ? 'Change follow-up' : 'Set follow-up'}
      subtitle={company.company_name}
      footer={<Buttons busy={save.isPending} label="Save follow-up" onCancel={onClose} onSave={submit} />}
    >
      {f.formError && <Notice tone="error">{f.formError}</Notice>}
      <div>
        <label className={labelCls} htmlFor="fu-at">Follow up on <Star /></label>
        <input id="fu-at" type="datetime-local" className={inputCls} value={at} onChange={(e) => { setAt(e.target.value); f.clear('follow_up_on'); }} />
        <FieldError message={f.errors.follow_up_on} />
      </div>
      <div>
        <label className={labelCls} htmlFor="fu-note">Note</label>
        <textarea id="fu-note" rows={3} className={textareaCls} placeholder="What to do or say next time" value={note} onChange={(e) => { setNote(e.target.value); f.clear('note'); }} />
        <FieldError message={f.errors.note} />
      </div>
    </Modal>
  );
};
