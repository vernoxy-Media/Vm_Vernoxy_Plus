import type { HelpTopic } from '../help-topic';
import { ADMIN_TOPICS } from './admin.topics';
import { EVERYDAY_TOPICS } from './everyday.topics';
import { SALES_TOPICS } from './sales.topics';
import { WORK_TOPICS } from './work.topics';

/**
 * Everything the assistant can answer without an AI service. When a feature is added or a button is renamed, change it
 * here, then run `pnpm assistant:questions` to refresh docs/assistant-question-bank.md.
 */
export const HELP_TOPICS: HelpTopic[] = [...EVERYDAY_TOPICS, ...WORK_TOPICS, ...SALES_TOPICS, ...ADMIN_TOPICS];
