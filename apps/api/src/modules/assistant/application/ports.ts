import type { LiveTool, Viewer } from '../domain/help-topic';

export interface PersonRecord {
  emp_id: number;
  role_id?: number;
  role_name?: string;
  dep_id?: number;
  email: string;
}

export interface ViewerPort {
  load(empId: number): Promise<Viewer>;
}

export interface KbArticle {
  article_id: number;
  /** Changes with every published version, so an old answer is not reused for new text. */
  version_id: number;
  code: string;
  title: string;
  text: string;
  title_match: boolean;
}

export interface KnowledgePort {
  /** Published articles this person may read, best match first. */
  search(terms: string[], person: PersonRecord, limit: number): Promise<KbArticle[]>;
}

export interface LiveFact {
  label: string;
  value: string;
}

export interface LiveResult {
  facts: LiveFact[];
  /** More than what is listed. */
  more: number;
}

export interface LiveDataPort {
  read(tool: LiveTool, empId: number, lang: 'en' | 'hi' | 'gu'): Promise<LiveResult>;
}

export interface AiMessage {
  role: 'system' | 'user';
  content: string;
}

export interface AiPort {
  readonly enabled: boolean;
  /** The text of the answer, or null when no AI service could give one. */
  complete(messages: AiMessage[]): Promise<string | null>;
}
