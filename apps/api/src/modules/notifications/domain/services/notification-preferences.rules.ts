export const ISSUE_NOTIFICATION_EVENTS = [
  'issue_assigned',
  'issue_mentioned',
  'issue_commented',
  'issue_status_changed',
  'issue_moved',
  'issue_due_digest',
  'automation_rule',
] as const;

export type IssueNotificationEventKey = (typeof ISSUE_NOTIFICATION_EVENTS)[number];
export type NotificationChannel = 'in_app' | 'email';
export type EmailDigestMode = 'instant' | 'daily_digest' | 'never';

export const ISSUE_EVENT_LABELS: Record<IssueNotificationEventKey, string> = {
  issue_assigned: 'Assigned to you',
  issue_mentioned: 'Mentioned in a comment or description',
  issue_commented: 'New comment on an issue you are assigned to, reported, or watch',
  issue_status_changed: 'Status changed on an issue you are assigned to, reported, or watch',
  issue_moved: 'Issue moved to another project',
  issue_due_digest: 'Due date tomorrow and overdue issues (daily summary)',
  automation_rule: 'Automation rule notifications',
};

export function defaultPreferenceEnabled(
  eventKey: IssueNotificationEventKey,
  channel: NotificationChannel,
): boolean {
  if (channel === 'in_app') return true;
  return eventKey === 'issue_assigned' || eventKey === 'issue_mentioned';
}

export function isIssueNotificationEventKey(raw: unknown): raw is IssueNotificationEventKey {
  return (
    typeof raw === 'string' &&
    (ISSUE_NOTIFICATION_EVENTS as readonly string[]).includes(raw)
  );
}
