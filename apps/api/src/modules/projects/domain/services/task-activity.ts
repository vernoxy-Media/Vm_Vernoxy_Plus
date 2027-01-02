const STAGE_NAMES: Record<string, string> = {
  assigned: 'To Do',
  in_progress: 'In Progress',
  hold: 'On Hold',
  in_qa: 'In QA',
  requested: 'In Review',
  completed: 'Done',
};

/** One task event as a line of the project's Activity. It starts with the task's code, which also decides who may see it. */
export function describeTaskEvent(taskCode: string, summary: string | null, details: unknown): string {
  const d = (details ?? {}) as { from_stage?: string | null; to_stage?: string | null };
  const text = (summary ?? '').trim();
  if (!d.to_stage || !d.from_stage || d.from_stage === d.to_stage) return `${taskCode}: ${text || 'Updated'}`;
  const move = `moved to ${STAGE_NAMES[d.to_stage] ?? d.to_stage}`;
  // The server writes "Stage changed to …" when nobody gave a reason; anything else is the reason
  return !text || text.startsWith('Stage changed to') ? `${taskCode}: ${move}` : `${taskCode}: ${move}. ${text}`;
}
