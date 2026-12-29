export interface SmartValueContext {
  issue?: {
    key?: string | null;
    summary?: string | null;
    status?: string | null;
    assignee?: string | null;
    reporter?: string | null;
    priority?: string | null;
    dueDate?: string | null;
  } | null;
  initiator?: string | null;
  ruleName?: string | null;
  now?: Date;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Escapes markdown/HTML control characters in substituted smart values for comments
 * so issue summaries or user names cannot inject markdown links or HTML.
 */
export function escapeCommentValue(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/([\\`*_[\]])/g, '\\$1');
}

function formatNowIst(date: Date): string {
  // Asia/Kolkata is UTC+05:30 (fixed offset, no DST)
  const ist = new Date(date.getTime() + 330 * 60_000);
  const y = ist.getUTCFullYear();
  const m = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const d = String(ist.getUTCDate()).padStart(2, '0');
  const hh = String(ist.getUTCHours()).padStart(2, '0');
  const mm = String(ist.getUTCMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm} IST`;
}

export type SmartValueEscapeMode = 'plain' | 'html' | 'comment';

/**
 * Pure, safe smart-value replacement. Unknown {{tokens}} stay verbatim. No code execution.
 */
export function renderSmartValues(
  template: string,
  ctx: SmartValueContext,
  escapeMode: SmartValueEscapeMode = 'plain',
): string {
  if (!template) return '';
  const nowStr = formatNowIst(ctx.now ?? new Date());
  const map: Record<string, string> = {
    'issue.key': ctx.issue?.key ?? '',
    'issue.summary': ctx.issue?.summary ?? '',
    'issue.status': ctx.issue?.status ?? '',
    'issue.assignee': ctx.issue?.assignee ?? 'Unassigned',
    'issue.reporter': ctx.issue?.reporter ?? '',
    'issue.priority': ctx.issue?.priority ?? '',
    'issue.dueDate': ctx.issue?.dueDate ?? 'None',
    initiator: ctx.initiator ?? 'System',
    'rule.name': ctx.ruleName ?? '',
    now: nowStr,
  };

  return template.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (match, key: string) => {
    if (!(key in map)) return match;
    const raw = map[key];
    if (escapeMode === 'html') return escapeHtml(raw);
    if (escapeMode === 'comment') return escapeCommentValue(raw);
    return raw;
  });
}
