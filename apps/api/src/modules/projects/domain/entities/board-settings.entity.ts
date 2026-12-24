export class BoardSettingsValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BoardSettingsValidationError';
  }
}

export const ALLOWED_SWIMLANES = ['none', 'epic', 'assignee', 'priority'] as const;
export type BoardSwimlane = (typeof ALLOWED_SWIMLANES)[number];

export const ALLOWED_BOARD_STAGES = [
  'assigned',
  'in_progress',
  'in_qa',
  'hold',
  'requested',
  'completed',
] as const;
export type BoardStageKey = (typeof ALLOWED_BOARD_STAGES)[number];

export const DEFAULT_CARD_FIELDS = [
  'story_points',
  'labels',
  'epic',
  'due_date',
  'fix_version',
  'components',
  'priority',
  'assignee',
] as const;
export type BoardCardField = (typeof DEFAULT_CARD_FIELDS)[number];

export interface BoardQuickFilter {
  id: string;
  name: string;
  criteria: Record<string, unknown>;
}

export interface BoardSettings {
  project_id: number;
  swimlane: BoardSwimlane;
  wip_limits: Record<string, number | null>;
  card_fields: BoardCardField[];
  quick_filters: BoardQuickFilter[];
  row_version: number;
  updated_at: string | null;
}

export function defaultBoardSettings(projectId: number): BoardSettings {
  return {
    project_id: projectId,
    swimlane: 'none',
    wip_limits: {},
    card_fields: [...DEFAULT_CARD_FIELDS],
    quick_filters: [],
    row_version: 0,
    updated_at: null,
  };
}

export function validateAndNormalizeBoardSettings(input: {
  swimlane?: unknown;
  wip_limits?: unknown;
  card_fields?: unknown;
  quick_filters?: unknown;
}): {
  swimlane: BoardSwimlane;
  wip_limits: Record<string, number | null>;
  card_fields: BoardCardField[];
  quick_filters: BoardQuickFilter[];
} {
  const swimlaneRaw = input.swimlane ?? 'none';
  if (
    typeof swimlaneRaw !== 'string' ||
    !(ALLOWED_SWIMLANES as readonly string[]).includes(swimlaneRaw)
  ) {
    throw new BoardSettingsValidationError(
      `Invalid swimlane "${String(swimlaneRaw)}". Allowed: ${ALLOWED_SWIMLANES.join(', ')}.`,
    );
  }
  const swimlane = swimlaneRaw as BoardSwimlane;

  const wip_limits: Record<string, number | null> = {};
  if (input.wip_limits !== undefined && input.wip_limits !== null) {
    if (typeof input.wip_limits !== 'object' || Array.isArray(input.wip_limits)) {
      throw new BoardSettingsValidationError('wip_limits must be an object mapping stage to limit.');
    }
    for (const [stage, rawVal] of Object.entries(input.wip_limits as Record<string, unknown>)) {
      if (!(ALLOWED_BOARD_STAGES as readonly string[]).includes(stage)) {
        throw new BoardSettingsValidationError(`Invalid stage "${stage}" in wip_limits.`);
      }
      if (rawVal === null || rawVal === undefined || rawVal === '') {
        continue;
      }
      const n = Number(rawVal);
      if (!Number.isInteger(n) || n < 1 || n > 999) {
        throw new BoardSettingsValidationError(
          `WIP limit for "${stage}" must be a positive integer (1–999).`,
        );
      }
      wip_limits[stage] = n;
    }
  }

  let card_fields: BoardCardField[] = [...DEFAULT_CARD_FIELDS];
  if (input.card_fields !== undefined) {
    if (!Array.isArray(input.card_fields)) {
      throw new BoardSettingsValidationError('card_fields must be an array.');
    }
    const allowedSet = new Set<string>(DEFAULT_CARD_FIELDS);
    const seen = new Set<BoardCardField>();
    for (const item of input.card_fields) {
      if (typeof item !== 'string' || !allowedSet.has(item)) {
        throw new BoardSettingsValidationError(`Invalid card field "${String(item)}".`);
      }
      seen.add(item as BoardCardField);
    }
    card_fields = Array.from(seen);
  }

  const quick_filters: BoardQuickFilter[] = [];
  if (input.quick_filters !== undefined) {
    if (!Array.isArray(input.quick_filters)) {
      throw new BoardSettingsValidationError('quick_filters must be an array.');
    }
    if (input.quick_filters.length > 20) {
      throw new BoardSettingsValidationError('At most 20 quick filters are allowed per board.');
    }
    const seenIds = new Set<string>();
    for (let i = 0; i < input.quick_filters.length; i++) {
      const qf = input.quick_filters[i] as Record<string, unknown> | null;
      if (!qf || typeof qf !== 'object') {
        throw new BoardSettingsValidationError(`quick_filters[${i}] must be an object.`);
      }
      const name = typeof qf.name === 'string' ? qf.name.trim() : '';
      if (!name || name.length > 60) {
        throw new BoardSettingsValidationError(
          `quick_filters[${i}].name must be 1–60 characters.`,
        );
      }
      const id =
        typeof qf.id === 'string' && qf.id.trim()
          ? qf.id.trim().slice(0, 64)
          : `qf_${i + 1}`;
      if (seenIds.has(id)) {
        throw new BoardSettingsValidationError(`Duplicate quick filter id "${id}".`);
      }
      seenIds.add(id);
      const criteria =
        qf.criteria && typeof qf.criteria === 'object' && !Array.isArray(qf.criteria)
          ? (qf.criteria as Record<string, unknown>)
          : {};
      quick_filters.push({ id, name, criteria });
    }
  }

  return { swimlane, wip_limits, card_fields, quick_filters };
}
