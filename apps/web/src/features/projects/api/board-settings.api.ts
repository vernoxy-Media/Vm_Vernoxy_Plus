import { customFetch } from '@vernoxy-pulse/api-client';

export type BoardSwimlane = 'none' | 'epic' | 'assignee' | 'priority';

export type BoardCardField =
  | 'story_points'
  | 'labels'
  | 'epic'
  | 'due_date'
  | 'fix_version'
  | 'components'
  | 'priority'
  | 'assignee';

export const DEFAULT_BOARD_CARD_FIELDS: BoardCardField[] = [
  'story_points',
  'labels',
  'epic',
  'due_date',
  'fix_version',
  'components',
  'priority',
  'assignee',
];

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

export async function fetchBoardSettings(projectId: number): Promise<BoardSettings> {
  return customFetch<BoardSettings>(`/api/v1/projects/${projectId}/board-settings`);
}

export async function updateBoardSettings(
  projectId: number,
  body: {
    swimlane: BoardSwimlane;
    wip_limits: Record<string, number | null>;
    card_fields: BoardCardField[];
    quick_filters: BoardQuickFilter[];
  },
): Promise<BoardSettings> {
  return customFetch<BoardSettings>(`/api/v1/projects/${projectId}/board-settings`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}
