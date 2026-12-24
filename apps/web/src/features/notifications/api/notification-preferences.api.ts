import { customFetch } from '@vernoxy-pulse/api-client';

export type IssueNotificationEventKey =
  | 'issue_assigned'
  | 'issue_mentioned'
  | 'issue_commented'
  | 'issue_status_changed'
  | 'issue_moved'
  | 'issue_due_digest';

export type EmailDigestMode = 'instant' | 'daily_digest' | 'never';

export interface NotificationPreferenceRow {
  event_key: IssueNotificationEventKey;
  label: string;
  in_app: boolean;
  email: boolean;
}

export interface NotificationPreferencesResponse {
  email_digest_mode: EmailDigestMode;
  preferences: NotificationPreferenceRow[];
}

export async function fetchNotificationPreferences(): Promise<NotificationPreferencesResponse> {
  return customFetch<NotificationPreferencesResponse>(
    '/api/v1/me/notifications/preferences',
  );
}

export async function updateNotificationPreferences(body: {
  email_digest_mode: EmailDigestMode;
  preferences: Array<{ event_key: IssueNotificationEventKey; in_app: boolean; email: boolean }>;
}): Promise<NotificationPreferencesResponse> {
  return customFetch<NotificationPreferencesResponse>(
    '/api/v1/me/notifications/preferences',
    {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    },
  );
}
