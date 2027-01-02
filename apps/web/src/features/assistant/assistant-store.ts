import { useSyncExternalStore } from 'react';
import { customFetch } from '@vernoxy-pulse/api-client';

export type AssistantLang = 'en' | 'hi' | 'gu';

export interface AssistantAnswer {
  kind: 'guide' | 'live' | 'ai' | 'articles' | 'no_access' | 'none';
  lang: AssistantLang;
  text: string;
  /** `path` is the page of that task, bug or project. */
  facts: Array<{ label: string; value: string; path?: string }>;
  links: Array<{ label: string; path: string }>;
  suggestions: string[];
}

export interface AssistantTopics {
  ai_enabled: boolean;
  groups: Array<{ module: string; questions: Array<{ id: string; question: string; live: boolean }> }>;
}

export interface ChatEntry {
  id: number;
  question: string;
  answer?: AssistantAnswer;
  error?: string;
}

interface State {
  open: boolean;
  /** The chat belongs to this person; another person signing in on the same computer starts empty. */
  empId: number | null;
  entries: ChatEntry[];
  /** null: answer in the language of the question. */
  lang: AssistantLang | null;
}

// Every page draws its own layout, so the chat lives here and stays open while the person moves between pages.
// It is only in memory: a refresh or a sign-out clears it, because answers can hold personal data.
let state: State = { open: false, empId: null, entries: [], lang: null };
let nextId = 1;
const listeners = new Set<() => void>();
const set = (patch: Partial<State>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

export const useAssistant = () =>
  useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
  );

export const setAssistantOpen = (open: boolean) => set({ open });
export const setAssistantLang = (lang: AssistantLang | null) => set({ lang });
export const clearAssistant = () => set({ entries: [] });
export const claimAssistant = (empId: number | null) => {
  if (state.empId !== empId) set({ empId, entries: [], open: false });
};

export const fetchAssistantTopics = (lang: AssistantLang) => customFetch<AssistantTopics>(`/api/v1/assistant/topics?lang=${lang}`);

const messageOf = (e: unknown) => {
  const p = e as { status?: number; detail?: string; message?: string } | null;
  if (p?.status === 429) return 'Too many questions in a short time. Wait a minute and try again.';
  return p?.detail || 'The assistant could not be reached. Check your connection and try again.';
};

export async function askAssistant(question: string): Promise<void> {
  const q = question.trim();
  if (!q || state.entries.some((e) => !e.answer && !e.error)) return;
  const id = nextId++;
  const owner = state.empId;
  const previous = state.entries.slice(-2).map((e) => e.question);
  set({ entries: [...state.entries, { id, question: q }] });
  const finish = (patch: Partial<ChatEntry>) => {
    if (state.empId === owner) set({ entries: state.entries.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
  };
  try {
    const answer = await customFetch<AssistantAnswer>('/api/v1/assistant/ask', {
      method: 'POST',
      body: JSON.stringify({ question: q, ...(previous.length ? { previous } : {}), ...(state.lang ? { lang: state.lang } : {}) }),
    });
    finish({ answer });
  } catch (e) {
    finish({ error: messageOf(e) });
  }
}

export const retryAssistant = (entry: ChatEntry) => {
  set({ entries: state.entries.filter((e) => e.id !== entry.id) });
  void askAssistant(entry.question);
};
