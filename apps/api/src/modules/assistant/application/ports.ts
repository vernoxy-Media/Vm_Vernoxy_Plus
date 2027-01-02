import type { Lang, LiveTool, Viewer } from '../domain/help-topic';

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
  /** The page of this task, bug or project. */
  path?: string;
}

export interface LiveResult {
  /** The answer itself. Left out: the text of the topic. */
  text?: string;
  facts: LiveFact[];
  /** More than what is listed. */
  more: number;
  /** Questions that go further into it. */
  asks?: string[];
  /** A better page than the one of the tool. */
  path?: string;
  /** Nothing with that key or name among what the person may see. */
  missing?: boolean;
}

export interface LiveCall {
  tool: LiveTool;
  /** Names, keys and filters taken from the question: never trusted, only searched for. */
  args: string[];
  /** The whole question: tells apart people who share a first name. */
  question?: string;
}

export interface LiveDataPort {
  /** Always with the rights of the person who is signed in. */
  read(call: LiveCall, viewer: Viewer, lang: Lang): Promise<LiveResult>;
  /** The projects this person may open. */
  projectNames(viewer: Viewer): Promise<string[]>;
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
