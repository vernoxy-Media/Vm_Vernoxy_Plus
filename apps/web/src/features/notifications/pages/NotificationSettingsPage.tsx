import React, { useEffect, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, CheckCircle2, Loader2, Mail } from 'lucide-react';
import { SearchSelect } from '@/shared/ui/SearchSelect';
import { parseApiError } from '@/shared/utils/api-error';
import {
  fetchNotificationPreferences,
  updateNotificationPreferences,
  type EmailDigestMode,
  type NotificationPreferenceRow,
} from '../api/notification-preferences.api';

const JIRA_SELECT_BTN =
  'h-8 w-full rounded-[3px] border-2 border-[#DFE1E6] bg-[#FAFBFC] px-2 text-[14px] text-[#172B4D] hover:bg-[#EBECF0]';

export const NotificationSettingsPage: React.FC = () => {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['my-notification-preferences'],
    queryFn: fetchNotificationPreferences,
  });

  const [digestMode, setDigestMode] = useState<EmailDigestMode>('instant');
  const [rows, setRows] = useState<NotificationPreferenceRow[]>([]);
  const [saving, setSaving] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!data) return;
    setDigestMode(data.email_digest_mode);
    setRows(data.preferences);
  }, [data]);

  const persist = async (nextMode: EmailDigestMode, nextRows: NotificationPreferenceRow[]) => {
    setSaving(true);
    setError(null);
    setSavedBanner(false);
    try {
      const updated = await updateNotificationPreferences({
        email_digest_mode: nextMode,
        preferences: nextRows.map((r) => ({
          event_key: r.event_key,
          in_app: r.in_app,
          email: r.email,
        })),
      });
      qc.setQueryData(['my-notification-preferences'], updated);
      setSavedBanner(true);
      setTimeout(() => setSavedBanner(false), 2500);
    } catch (err) {
      setError(parseApiError(err, 'Failed to save notification preferences').message);
    } finally {
      setSaving(false);
    }
  };

  const toggle = (idx: number, channel: 'in_app' | 'email') => {
    const nextRows = rows.map((r, i) =>
      i === idx ? { ...r, [channel]: !r[channel] } : r,
    );
    setRows(nextRows);
    void persist(digestMode, nextRows);
  };

  const changeDigestMode = (mode: EmailDigestMode) => {
    setDigestMode(mode);
    void persist(mode, rows);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[22px] font-semibold text-[#172B4D]">Notification settings</h1>
          <p className="mt-1 text-[13px] text-[#5E6C84]">
            Choose how you want to be notified about issue activity. You are never notified for your own changes.
          </p>
        </div>
        <div className="flex items-center gap-2 text-[13px]">
          {saving && (
            <span className="inline-flex items-center gap-1 text-[#5E6C84]">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving…
            </span>
          )}
          {savedBanner && !saving && (
            <span className="inline-flex items-center gap-1 text-[#006644]">
              <CheckCircle2 className="h-4 w-4" /> Saved
            </span>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-[3px] border border-[#FFBDAD] bg-[#FFEBE6] px-3 py-2 text-[13px] text-[#BF2600]">
          {error}
        </div>
      )}

      <div className="rounded-[3px] border border-[#DFE1E6] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[14px] font-semibold text-[#172B4D]">Email delivery</p>
            <p className="text-[12px] text-[#5E6C84]">
              Instant emails batch updates on the same issue within 2 minutes. Daily digest sends at 09:00 IST.
            </p>
          </div>
          <div className="w-56">
            <SearchSelect
              aria-label="Email me"
              value={digestMode}
              onChange={(v) => changeDigestMode(v as EmailDigestMode)}
              options={[
                { value: 'instant', label: 'Email me: Instantly' },
                { value: 'daily_digest', label: 'Email me: Daily digest' },
                { value: 'never', label: 'Email me: Never' },
              ]}
              buttonClassName={JIRA_SELECT_BTN}
            />
          </div>
        </div>
      </div>

      {isLoading ? (
        <div className="space-y-2">
          <div className="h-12 animate-pulse rounded-[3px] bg-[#F4F5F7]" />
          <div className="h-12 animate-pulse rounded-[3px] bg-[#F4F5F7]" />
        </div>
      ) : (
        <div className="overflow-hidden rounded-[3px] border border-[#DFE1E6] bg-white">
          <table className="w-full border-collapse text-left text-[14px]">
            <thead>
              <tr className="border-b border-[#DFE1E6] bg-[#FAFBFC] text-[11px] font-bold uppercase tracking-[0.04em] text-[#5E6C84]">
                <th className="px-4 py-3">Event</th>
                <th className="w-28 px-4 py-3 text-center">
                  <span className="inline-flex items-center gap-1">
                    <Bell className="h-3.5 w-3.5" /> In app
                  </span>
                </th>
                <th className="w-28 px-4 py-3 text-center">
                  <span className="inline-flex items-center gap-1">
                    <Mail className="h-3.5 w-3.5" /> Email
                  </span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#DFE1E6]">
              {rows.map((row, idx) => (
                <tr key={row.event_key} className="hover:bg-[#FAFBFC]">
                  <td className="px-4 py-3 text-[#172B4D]">{row.label}</td>
                  <td className="px-4 py-3 text-center">
                    <input
                      type="checkbox"
                      aria-label={`${row.label} in app`}
                      checked={row.in_app}
                      onChange={() => toggle(idx, 'in_app')}
                      className="h-4 w-4 cursor-pointer rounded accent-[#0052CC]"
                    />
                  </td>
                  <td className="px-4 py-3 text-center">
                    <input
                      type="checkbox"
                      aria-label={`${row.label} email`}
                      checked={row.email}
                      disabled={digestMode === 'never'}
                      onChange={() => toggle(idx, 'email')}
                      className="h-4 w-4 cursor-pointer rounded accent-[#0052CC] disabled:cursor-not-allowed disabled:opacity-40"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
