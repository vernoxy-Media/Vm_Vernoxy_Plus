import type { TaskComment, TaskCommentMentionedEmployee } from '../api/task-comments.api';

export interface ActivityWorkLogEntry {
  log_id: string;
  employee_id: number;
  employee_name: string;
  action: 'start' | 'pause' | 'resume' | 'finish' | string;
  timestamp: string;
  duration_seconds?: number | null;
  note?: string | null;
  phase?: string | null;
  code?: string;
  title?: string;
}

export interface ActivityHistoryEntry {
  history_id: string;
  event_type: string;
  actor_id?: number | null;
  actor_name?: string | null;
  from_stage?: string | null;
  to_stage?: string | null;
  note?: string | null;
  created_at: string;
}

export type UnifiedActivityItem =
  | { kind: 'comment'; id: string; timestamp: string; comment: TaskComment }
  | { kind: 'worklog'; id: string; timestamp: string; worklog: ActivityWorkLogEntry }
  | { kind: 'history'; id: string; timestamp: string; history: ActivityHistoryEntry };

const COMMENT_AUDIT_EVENTS = new Set(['comment_added', 'comment_edited', 'comment_deleted']);

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export interface MentionSegment {
  text: string;
  emp_id?: number;
}

/**
 * Splits plain-text comment content into plain segments and @mention segments
 * using ONLY the stored mentioned employees resolved from mentioned_emp_ids.
 */
export function tokenizeCommentMentions(
  body: string,
  mentionedEmployees: TaskCommentMentionedEmployee[],
): MentionSegment[] {
  if (!body) return [];
  const valid = mentionedEmployees.filter((m) => m.name && m.name.trim().length > 0);
  if (valid.length === 0) return [{ text: body }];

  const byLowerName = new Map<string, number>();
  for (const m of valid) {
    const key = m.name.toLowerCase();
    if (!byLowerName.has(key)) byLowerName.set(key, m.emp_id);
  }

  const names = Array.from(byLowerName.keys()).sort((a, b) => b.length - a.length);
  const re = new RegExp(`(@(?:${names.map(escapeRegex).join('|')}))`, 'gi');
  const parts = body.split(re);

  const out: MentionSegment[] = [];
  for (let i = 0; i < parts.length; i += 1) {
    const part = parts[i];
    if (!part) continue;
    if (part.startsWith('@')) {
      const empId = byLowerName.get(part.slice(1).toLowerCase());
      if (empId !== undefined) {
        out.push({ text: part, emp_id: empId });
        continue;
      }
    }
    out.push({ text: part });
  }
  return out;
}

/**
 * Merges comments, work logs, and non-comment history entries newest-first for the Jira "All" activity feed.
 */
export function mergeTaskActivity(params: {
  comments: TaskComment[];
  worklog: ActivityWorkLogEntry[];
  history: ActivityHistoryEntry[];
}): UnifiedActivityItem[] {
  const items: UnifiedActivityItem[] = [];

  for (const comment of params.comments) {
    items.push({
      kind: 'comment',
      id: `comment-${comment.comment_id}`,
      timestamp: comment.created_at,
      comment,
    });
  }

  for (const wl of params.worklog) {
    items.push({
      kind: 'worklog',
      id: `worklog-${wl.log_id}`,
      timestamp: wl.timestamp,
      worklog: wl,
    });
  }

  for (const h of params.history) {
    if (COMMENT_AUDIT_EVENTS.has(h.event_type)) continue;
    items.push({
      kind: 'history',
      id: `history-${h.history_id}`,
      timestamp: h.created_at,
      history: h,
    });
  }

  return items.sort((a, b) => +new Date(b.timestamp) - +new Date(a.timestamp));
}
