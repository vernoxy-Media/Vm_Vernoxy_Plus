import type { TaskStage } from '../types';

/**
 * The five stages of a task, named the way a Jira board names them. The stages themselves are fixed by the
 * task workflow, so every screen (board, list, filters, issue view) uses these names and they always agree.
 */
export const STAGE_NAME: Record<TaskStage, string> = {
  assigned: 'To Do',
  in_progress: 'In Progress',
  hold: 'On Hold',
  requested: 'In Review',
  completed: 'Done',
};

/** Status lozenge colours, as in Jira: small uppercase pills. */
export const STAGE_LOZENGE: Record<TaskStage, string> = {
  assigned: 'bg-[#DFE1E6] text-[#42526E]',
  in_progress: 'bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-dark,#0747A6)]',
  hold: 'bg-[#FFF0B3] text-[#172B4D]',
  requested: 'bg-[#EAE6FF] text-[#403294]',
  completed: 'bg-[#E3FCEF] text-[#006644]',
};

/** "In QA" is a stage of its own; the boards show it in the In Progress column because the generated stage type has five. */
export const IN_QA = { name: 'In QA', lozenge: 'bg-[#E6FCFF] text-[#006644]' };
export const isInQa = (stage: unknown): boolean => String(stage) === 'in_qa';

export const stageName = (stage: string): string => isInQa(stage) ? IN_QA.name : STAGE_NAME[stage as TaskStage] ?? stage;
