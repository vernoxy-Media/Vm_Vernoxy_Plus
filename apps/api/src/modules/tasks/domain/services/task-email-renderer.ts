import type { EmailDigestMode } from '../../../notifications/public-api';

export interface OutboxEmailItem {
  event_key: string;
  task_id: number | null;
  task_code: string | null;
  task_title: string | null;
  actor_name: string | null;
  summary_line: string;
  comment_body: string | null;
}

function esc(s: string): string {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function computeSendAfter(digestMode: EmailDigestMode, now: Date = new Date()): Date {
  if (digestMode === 'daily_digest') {
    // Next 09:00 Asia/Kolkata (UTC+05:30 = 03:30 UTC)
    const istOffsetMs = 330 * 60_000;
    const istNow = new Date(now.getTime() + istOffsetMs);
    const targetUtc = new Date(
      Date.UTC(
        istNow.getUTCFullYear(),
        istNow.getUTCMonth(),
        istNow.getUTCDate(),
        3,
        30,
        0,
        0,
      ),
    );
    if (targetUtc.getTime() <= now.getTime()) {
      targetUtc.setUTCDate(targetUtc.getUTCDate() + 1);
    }
    return targetUtc;
  }
  // Instant: 2-minute grouping window
  return new Date(now.getTime() + 2 * 60_000);
}

export function computeNextRetryAt(attemptsAfterFailure: number, now: Date = new Date()): Date {
  const mins = attemptsAfterFailure <= 1 ? 1 : attemptsAfterFailure === 2 ? 5 : 15;
  return new Date(now.getTime() + mins * 60_000);
}

export function applyEmailRedirect(
  intendedTo: string,
  subject: string,
  text: string,
  html: string,
  redirectTo?: string | null,
): { to: string; subject: string; text: string; html: string } {
  const target = redirectTo?.trim();
  if (!target) {
    return { to: intendedTo, subject, text, html };
  }
  const bannerText = `[DEV REDIRECT] Intended recipient: ${intendedTo}\n\n`;
  const bannerHtml = `<div style="background:#FFFAE6;border:1px solid #FFE380;color:#172B4D;padding:8px 12px;margin-bottom:16px;font-size:12px;border-radius:3px;"><strong>Intended recipient:</strong> ${esc(intendedTo)}</div>`;
  return {
    to: target,
    subject,
    text: bannerText + text,
    html: bannerHtml + html,
  };
}

export function renderGroupedIssueEmail(
  params: {
    taskCode: string;
    taskTitle: string;
    items: OutboxEmailItem[];
  },
  appUrl: string,
): { subject: string; text: string; html: string } {
  const baseUrl = appUrl.replace(/\/+$/, '');
  const issueUrl = `${baseUrl}/issues/${encodeURIComponent(params.taskCode)}`;
  const prefsUrl = `${baseUrl}/settings/notifications`;
  const subject = `[${params.taskCode}] ${params.taskTitle}`;

  const latestComment = [...params.items]
    .reverse()
    .find((i) => i.comment_body && i.comment_body.trim())?.comment_body;

  const textLines = [
    `${params.taskCode}: ${params.taskTitle}`,
    '',
    ...params.items.map(
      (i) => `- ${i.summary_line}${i.actor_name ? ` (${i.actor_name})` : ''}`,
    ),
    ...(latestComment ? ['', 'Latest comment:', latestComment] : []),
    '',
    `View issue: ${issueUrl}`,
    `Notification settings: ${prefsUrl}`,
  ];

  const htmlItems = params.items
    .map(
      (i) =>
        `<li style="margin:4px 0;color:#172B4D;">${esc(i.summary_line)}${
          i.actor_name ? ` <span style="color:#5E6C84;">by ${esc(i.actor_name)}</span>` : ''
        }</li>`,
    )
    .join('');

  const commentHtml = latestComment
    ? `<blockquote style="margin:12px 0;padding:10px 12px;border-left:3px solid #DFE1E6;background:#FAFBFC;color:#172B4D;font-size:13px;white-space:pre-line;">${esc(latestComment)}</blockquote>`
    : '';

  const html = `
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #DFE1E6;border-radius:3px;background:#FFFFFF;">
  <p style="margin:0 0 6px;font-size:12px;font-weight:700;color:#0052CC;">${esc(params.taskCode)}</p>
  <h2 style="margin:0 0 16px;font-size:18px;color:#172B4D;">${esc(params.taskTitle)}</h2>
  <ul style="margin:0 0 16px;padding-left:18px;font-size:14px;">${htmlItems}</ul>
  ${commentHtml}
  <p style="margin:20px 0;">
    <a href="${esc(issueUrl)}" style="display:inline-block;background:#0052CC;color:#FFFFFF;text-decoration:none;padding:8px 16px;border-radius:3px;font-size:14px;font-weight:600;">View issue</a>
  </p>
  <hr style="border:none;border-top:1px solid #DFE1E6;margin:20px 0 12px;" />
  <p style="margin:0;font-size:12px;color:#5E6C84;">
    Manage your <a href="${esc(prefsUrl)}" style="color:#0052CC;text-decoration:none;">Notification settings</a>.
  </p>
</div>`;

  return { subject, text: textLines.join('\n'), html };
}

export function renderDigestEmail(
  params: { items: OutboxEmailItem[] },
  appUrl: string,
): { subject: string; text: string; html: string } {
  const baseUrl = appUrl.replace(/\/+$/, '');
  const prefsUrl = `${baseUrl}/settings/notifications`;
  const subject = `Vernoxy Pulse: Your daily issue summary (${params.items.length} update${params.items.length === 1 ? '' : 's'})`;

  const textLines = [
    'Daily issue summary:',
    '',
    ...params.items.map((i) => {
      const prefix = i.task_code ? `[${i.task_code}] ` : '';
      return `- ${prefix}${i.summary_line}${i.task_code ? ` (${baseUrl}/issues/${i.task_code})` : ''}`;
    }),
    '',
    `Notification settings: ${prefsUrl}`,
  ];

  const htmlRows = params.items
    .map((i) => {
      const link = i.task_code
        ? `<a href="${esc(`${baseUrl}/issues/${encodeURIComponent(i.task_code)}`)}" style="color:#0052CC;font-weight:600;text-decoration:none;">${esc(i.task_code)}</a> `
        : '';
      return `<li style="margin:6px 0;color:#172B4D;">${link}${esc(i.summary_line)}</li>`;
    })
    .join('');

  const html = `
<div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #DFE1E6;border-radius:3px;background:#FFFFFF;">
  <h2 style="margin:0 0 12px;font-size:18px;color:#172B4D;">Your daily issue summary</h2>
  <ul style="margin:0 0 16px;padding-left:18px;font-size:14px;">${htmlRows}</ul>
  <hr style="border:none;border-top:1px solid #DFE1E6;margin:20px 0 12px;" />
  <p style="margin:0;font-size:12px;color:#5E6C84;">
    Manage your <a href="${esc(prefsUrl)}" style="color:#0052CC;text-decoration:none;">Notification settings</a>.
  </p>
</div>`;

  return { subject, text: textLines.join('\n'), html };
}
