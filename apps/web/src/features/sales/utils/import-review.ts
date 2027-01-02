import type { ImportExistingMatch } from '../types/sales.types';

export type ImportDuplicateAction = 'update_all' | 'add_new_only' | 'skip' | 'create_new';
export type FieldChoice = 'keep_saved' | 'use_new';
/** What the user says about a saved company that has the same mobile or email but another name. */
export type MatchDecision = 'create_new' | 'update_all' | 'skip';
/** For companies that are in the database already: keep them as they are, or use the values of the file. */
export type SavedMode = 'keep' | 'use_new';

/** The values of the file are used, except the company name: a saved name only changes when the user picks the new one. */
export function initialFieldChoices(existing: ImportExistingMatch[]): Record<string, Record<string, FieldChoice>> {
  const out: Record<string, Record<string, FieldChoice>> = {};
  for (const item of existing) {
    for (const d of item.diffs ?? []) {
      if (d.kind !== 'changed') continue;
      (out[item.row] ??= {})[d.choice_key ?? d.field] = d.field === 'name' ? 'keep_saved' : 'use_new';
    }
  }
  return out;
}

export interface ImportPlan {
  created: number;
  updated: number;
  unchanged: number;
  /** Companies the user still has to decide about. */
  undecided: number;
  actions: Record<string, ImportDuplicateAction>;
}

/** What an import would do now, and the action to send for each row that matches a saved company. */
export function planImport(
  existing: ImportExistingMatch[],
  input: { newCount: number; exactDuplicates: number; mode: SavedMode; decisions: Record<string, MatchDecision>; canEdit: boolean },
): ImportPlan {
  const plan: ImportPlan = { created: input.newCount, updated: 0, unchanged: input.exactDuplicates, undecided: 0, actions: {} };
  for (const item of existing) {
    const chosen = item.name_differs ? input.decisions[item.row] : input.mode === 'use_new' ? 'update_all' : 'skip';
    if (!chosen) plan.undecided++;
    const action: ImportDuplicateAction = !chosen || (chosen === 'update_all' && !input.canEdit) ? 'skip' : chosen;
    plan.actions[item.row] = action;
    if (action === 'create_new') plan.created++;
    else if (action === 'update_all') plan.updated++;
    else if (chosen) plan.unchanged++;
  }
  return plan;
}

const companies = (n: number): string => `${n} ${n === 1 ? 'Company' : 'Companies'}`;

export function importLabel(plan: ImportPlan): string {
  if (plan.created > 0 && plan.updated > 0) return `Add ${plan.created} New & Update ${plan.updated}`;
  if (plan.created > 0) return `Import ${plan.created} New ${plan.created === 1 ? 'Company' : 'Companies'}`;
  if (plan.updated > 0) return `Update ${companies(plan.updated)}`;
  return 'Nothing to Import';
}
