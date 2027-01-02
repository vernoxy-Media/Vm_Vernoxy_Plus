import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, ArrowUp, Bug, CalendarCheck, Check, ChevronDown, Clock, Copy, FolderKanban, List, ListChecks, RotateCcw, SquarePen, TimerReset, X, type LucideIcon } from 'lucide-react';
import { useAuth } from '@/features/auth/context/AuthContext';
import { LoadingText, SectionLoader } from '@/shared/ui/Loader';
import { roomFor } from '@/shared/utils/ui-scale';
import { AssistantLogo } from './AssistantLogo';
import {
  askAssistant,
  clearAssistant,
  fetchAssistantTopics,
  retryAssistant,
  setAssistantLang,
  setAssistantOpen,
  useAssistant,
  type AssistantAnswer,
  type AssistantLang,
  type ChatEntry,
} from './assistant-store';

const MAX = 500;
const ICON = 'flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#42526E] hover:bg-[#EBECF0] hover:text-[#172B4D] focus-visible:outline-2 focus-visible:outline-[#4C9AFF]';
const CHIP = 'min-h-10 cursor-pointer rounded-xl border border-[#DFE1E6] bg-white px-3.5 py-2 text-left text-[13px] leading-snug text-[#172B4D] transition-colors hover:border-[color:var(--ac-400,#4C9AFF)] hover:bg-[color:var(--ac-50,#DEEBFF)] disabled:cursor-default disabled:opacity-50';

/** The cards of an empty chat, by topic. */
const START: Array<[string, LucideIcon]> = [
  ['leave-balance', CalendarCheck],
  ['my-tasks', ListChecks],
  ['my-bugs', Bug],
  ['running-timer', TimerReset],
  ['my-projects', FolderKanban],
  ['attendance-today', Clock],
];
const TEXT: Record<AssistantLang, { hello: string; intro: string; ask: string; check: string; all: string; yours: string; source: Record<AssistantAnswer['kind'], string> }> = {
  en: {
    hello: 'How can I help you, {name}?',
    intro: 'Ask about your tasks, bugs, projects, leave and attendance, or how the app works, in English, Hindi or Gujarati.',
    ask: 'Ask anything about the app',
    check: 'The assistant can make mistakes. Check important details.',
    all: 'All questions',
    yours: 'Your data',
    source: { guide: 'App guide', live: 'Live data, within your access', ai: 'Written by AI, please check important points', articles: 'Knowledge Base', no_access: '', none: '' },
  },
  hi: {
    hello: '{name}, main aapki kya madad karu?',
    intro: 'Apne tasks, bugs, projects, leave, attendance ya app ke baare me Hindi, English ya Gujarati me poochein.',
    ask: 'App ke baare me kuch bhi poochein',
    check: 'Assistant se galti ho sakti hai. Zaroori baat check kar lein.',
    all: 'Saare sawal',
    yours: 'Aapka data',
    source: { guide: 'App guide', live: 'Live data, aapke access ke hisaab se', ai: 'AI ne likha hai, zaroori baat check kar lein', articles: 'Knowledge Base', no_access: '', none: '' },
  },
  gu: {
    hello: '{name}, હું તમારી શું મદદ કરું?',
    intro: 'તમારા tasks, bugs, projects, રજા, હાજરી કે એપ વિશે ગુજરાતી, હિન્દી કે English માં પૂછો.',
    ask: 'એપ વિશે કંઈપણ પૂછો',
    check: 'Assistant થી ભૂલ થઈ શકે છે. મહત્વની વાત તપાસી લો.',
    all: 'બધા પ્રશ્નો',
    yours: 'તમારો data',
    source: { guide: 'App guide', live: 'Live data, તમારા access પ્રમાણે', ai: 'AI એ લખ્યું છે, મહત્વની વાત તપાસી લો', articles: 'Knowledge Base', no_access: '', none: '' },
  },
};

/** **bold** and line breaks only: everything else stays plain text, so an answer can never add HTML or a link. */
const Rich: React.FC<{ text: string }> = ({ text }) => (
  <p className="whitespace-pre-wrap break-words">
    {text.split(/\*\*(.+?)\*\*/g).map((part, i) => (i % 2 ? <strong key={i} className="font-semibold">{part}</strong> : part))}
  </p>
);

const CopyAnswer: React.FC<{ answer: AssistantAnswer }> = ({ answer }) => {
  const [done, setDone] = useState(false);
  const copy = async () => {
    const text = [answer.text.replace(/\*\*(.+?)\*\*/g, '$1'), ...answer.facts.map((f) => (f.value ? `${f.label}: ${f.value}` : f.label))].join('\n');
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      /* the browser does not allow copying: the button simply stays as it is */
    }
  };
  return (
    <button type="button" onClick={() => void copy()} aria-label={done ? 'Copied' : 'Copy answer'} title={done ? 'Copied' : 'Copy answer'} className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[#6B778C] hover:bg-[#EBECF0] hover:text-[#172B4D] focus-visible:outline-2 focus-visible:outline-[#4C9AFF] max-sm:h-10 max-sm:w-10">
      {done ? <Check className="h-3.5 w-3.5 text-[#006644]" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
};

/** On a phone the panel covers the page that was just opened. */
const closeOnPhone = () => !roomFor(1024) && setAssistantOpen(false);

const Answer: React.FC<{ entry: ChatEntry; last: boolean }> = ({ entry, last }) => {
  const a = entry.answer;
  if (entry.error) {
    return (
      <div role="alert" className="rounded-xl bg-[#FFEBE6] px-4 py-3 text-[14px] text-[#BF2600]">
        <p>{entry.error}</p>
        <button type="button" onClick={() => retryAssistant(entry)} className="mt-1 inline-flex min-h-10 cursor-pointer items-center gap-1.5 font-medium underline-offset-2 hover:underline">
          <RotateCcw className="h-3.5 w-3.5" /> Try again
        </button>
      </div>
    );
  }
  if (!a) return <p className="py-1 text-[14px] text-[#5E6C84]"><LoadingText>…</LoadingText></p>;
  const source = TEXT[a.lang].source[a.kind];
  return (
    <div data-testid="assistant-answer" data-kind={a.kind} lang={a.lang === 'hi' ? 'hi-Latn' : a.lang} className="space-y-3">
      <div className="pt-0.5 text-[14px] leading-relaxed text-[#172B4D]">
        <Rich text={a.text} />
        {a.facts.length > 0 && (
          <dl className="mt-3 divide-y divide-[#EBECF0] rounded-xl border border-[#DFE1E6] bg-white px-3.5">
            {a.facts.map((f, i) => (
              <div key={i} className="flex items-baseline justify-between gap-3 py-2">
                <dt className="min-w-0 break-words text-[13px] text-[#42526E]">
                  {f.path ? (
                    <Link to={f.path} onClick={closeOnPhone} className="text-[color:var(--ac-main,#0052CC)] hover:underline">{f.label}</Link>
                  ) : (
                    f.label
                  )}
                </dt>
                {f.value && <dd className="shrink-0 max-w-[55%] text-right text-[13px] font-semibold">{f.value}</dd>}
              </div>
            ))}
          </dl>
        )}
        <div className="mt-1 flex items-center justify-between gap-2">
          <p className="text-[12px] text-[#5E6C84]">{source}</p>
          <CopyAnswer answer={a} />
        </div>
      </div>
      {a.links.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {a.links.map((l) => (
            <Link
              key={l.path}
              to={l.path}
              onClick={closeOnPhone}
              className="inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-full bg-[color:var(--ac-50,#DEEBFF)] px-3.5 text-[13px] font-medium text-[color:var(--ac-main,#0052CC)] hover:underline"
            >
              <span className="truncate">{l.label}</span> <ArrowRight className="h-3.5 w-3.5 shrink-0" />
            </Link>
          ))}
        </div>
      )}
      {last && a.suggestions.length > 0 && (
        <div className="flex flex-col items-start gap-1.5">
          {a.suggestions.map((s) => (
            <button key={s} type="button" onClick={() => void askAssistant(s)} className={CHIP}>{s}</button>
          ))}
        </div>
      )}
    </div>
  );
};

/** The chat of Pulse Assistant: on the right of the page, or over the whole screen on a phone. */
export const AssistantPanel: React.FC = () => {
  const { user } = useAuth();
  const { entries, lang } = useAssistant();
  const shown: AssistantLang = lang ?? entries[entries.length - 1]?.answer?.lang ?? 'en';
  const t = TEXT[shown];
  const [draft, setDraft] = useState('');
  const [listOpen, setListOpen] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const waiting = entries.some((e) => !e.answer && !e.error);
  const { data, isLoading, isError } = useQuery({ queryKey: ['assistant-topics', user?.emp_id, shown], queryFn: () => fetchAssistantTopics(shown), staleTime: 5 * 60_000 });

  useEffect(() => void input.current?.focus(), []);
  useEffect(() => {
    if (entries.length) void end.current?.scrollIntoView({ block: 'end' });
  }, [entries]);

  const close = () => {
    setAssistantOpen(false);
    document.getElementById('top-nav-assistant')?.focus();
  };
  const ask = (q: string) => {
    if (waiting || !q.trim()) return;
    setListOpen(false);
    setDraft('');
    void askAssistant(q);
  };

  const ready = data?.groups.flatMap((g) => g.questions) ?? [];
  const start = START.flatMap(([id, Icon]) => ready.filter((q) => q.id === id).map((q) => ({ ...q, Icon })));

  return (
    <section
      role="dialog"
      aria-label="Pulse Assistant"
      data-testid="assistant-panel"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.stopPropagation();
        close();
      }}
      // From a tablet up a card under the top bar, so the bell, the search and the account menu stay in reach
      className="msg-slide-up fixed inset-0 z-[70] flex flex-col overflow-hidden bg-white sm:bottom-3 sm:left-auto sm:right-3 sm:top-[64px] sm:w-[420px] sm:rounded-2xl sm:border sm:border-[#DFE1E6] sm:shadow-[0_16px_48px_rgba(9,30,66,0.22)] print:hidden"
    >
      <header className="flex h-16 shrink-0 items-center gap-1 border-b border-[#EBECF0] pl-4 pr-2">
        <AssistantLogo size={34} />
        <div className="ml-2 min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-semibold leading-tight text-[#172B4D]">Pulse Assistant</h2>
          <p className="truncate text-[12px] leading-snug text-[#5E6C84]">Vernoxy Pulse</p>
        </div>
        <label className="relative">
          <span className="sr-only">Answer language</span>
          <select
            value={lang ?? ''}
            onChange={(e) => setAssistantLang((e.target.value || null) as AssistantLang | null)}
            className="h-10 cursor-pointer appearance-none rounded-[3px] bg-transparent pl-2.5 pr-7 text-[13px] font-medium text-[#42526E] hover:bg-[#EBECF0] focus-visible:outline-2 focus-visible:outline-[#4C9AFF]"
          >
            <option value="">Auto</option>
            <option value="en">English</option>
            <option value="hi">Hinglish</option>
            <option value="gu">ગુજરાતી</option>
          </select>
          <ChevronDown className="pointer-events-none absolute right-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#5E6C84]" />
        </label>
        {entries.length > 0 && (
          <button type="button" onClick={clearAssistant} disabled={waiting} className={ICON} aria-label="New chat" title="New chat"><SquarePen className="h-4 w-4" /></button>
        )}
        <button type="button" onClick={close} className={ICON} aria-label="Close assistant" title="Close"><X className="h-5 w-5" /></button>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-4" aria-live="polite">
        {listOpen ? (
          <div data-testid="assistant-questions" className="space-y-4">
            {isLoading && <SectionLoader />}
            {isError && <p role="alert" className="text-[14px] text-[#BF2600]">The questions could not be loaded. Close the assistant and open it again.</p>}
            {data?.groups.map((g) => (
              <div key={g.module}>
                <h3 className="mb-1 text-[12px] font-semibold text-[#5E6C84]">{g.module}</h3>
                <ul>
                  {g.questions.map((q) => (
                    <li key={q.id}>
                      <button type="button" disabled={waiting} onClick={() => ask(q.question)} className="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-[3px] px-2 py-2 text-left text-[14px] text-[#172B4D] hover:bg-[#F4F5F7] disabled:opacity-50">
                        <span>{q.question}</span>
                        {q.live && <span className="shrink-0 rounded bg-[#E3FCEF] px-1.5 py-0.5 text-[11px] font-medium text-[#006644]">{t.yours}</span>}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div className="flex min-h-full flex-col justify-center gap-6">
            <div className="flex flex-col items-center text-center">
              <AssistantLogo size={68} className="mb-4 rounded-[20px] shadow-[0_10px_24px_rgba(37,99,235,0.28)]" />
              <p className="text-[21px] font-semibold leading-snug text-[#172B4D]">{t.hello.replace('{name}', user?.name?.split(' ')[0] ?? '')}</p>
              <p className="mt-1.5 max-w-[320px] text-[14px] leading-relaxed text-[#5E6C84]">{t.intro}</p>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {start.map(({ id, question, Icon }) => (
                <button key={id} type="button" onClick={() => ask(question)} className="flex min-h-24 cursor-pointer flex-col gap-2.5 rounded-xl border border-[#DFE1E6] bg-white p-3 text-left text-[13px] leading-snug text-[#172B4D] transition-[border-color,box-shadow] hover:border-[color:var(--ac-400,#4C9AFF)] hover:shadow-[0_4px_12px_rgba(9,30,66,0.1)] focus-visible:outline-2 focus-visible:outline-[#4C9AFF]">
                  <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-main,#0052CC)]"><Icon className="h-4 w-4" /></span>
                  {question}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <ol className="space-y-6">
            {entries.map((e, i) => (
              <li key={e.id} className="msg-pop space-y-4">
                <p className="ml-auto w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-[color:var(--ac-main,#0052CC)] px-4 py-2.5 text-[14px] text-white">{e.question}</p>
                <div className="flex gap-3">
                  <AssistantLogo size={28} />
                  <div className="min-w-0 flex-1"><Answer entry={e} last={i === entries.length - 1} /></div>
                </div>
              </li>
            ))}
          </ol>
        )}
        <div ref={end} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(draft);
        }}
        className="shrink-0 px-3 pb-2 pt-1"
      >
        <div className="rounded-2xl border border-[#C1C7D0] bg-white p-1.5 shadow-[0_2px_8px_rgba(9,30,66,0.08)] transition-colors focus-within:border-[color:var(--ac-main,#0052CC)]">
          <textarea
            ref={input}
            value={draft}
            maxLength={MAX}
            rows={Math.min(4, Math.max(1, Math.ceil(draft.length / 42), draft.split('\n').length))}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
              e.preventDefault();
              ask(draft);
            }}
            placeholder={t.ask}
            aria-label={t.ask}
            className="block min-h-10 w-full resize-none bg-transparent px-2.5 py-2 text-[14px] leading-6 text-[#172B4D] placeholder:text-[#6B778C] focus:outline-none max-sm:text-[16px]"
          />
          <div className="flex items-center justify-between">
          <button type="button" onClick={() => setListOpen((v) => !v)} aria-expanded={listOpen} className={`inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl px-2.5 text-[13px] font-medium focus-visible:outline-2 focus-visible:outline-[#4C9AFF] ${listOpen ? 'bg-[color:var(--ac-50,#DEEBFF)] text-[color:var(--ac-main,#0052CC)]' : 'text-[#42526E] hover:bg-[#EBECF0]'}`}>
            <List className="h-4 w-4" /> {t.all}
          </button>
          <button type="submit" disabled={waiting || !draft.trim()} aria-label="Send question" className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl bg-[color:var(--ac-main,#0052CC)] text-white hover:bg-[color:var(--ac-hover,#0065FF)] disabled:cursor-default disabled:bg-[#EBECF0] disabled:text-[#6B778C]">
            <ArrowUp className="h-5 w-5" />
          </button>
          </div>
        </div>
        <p className="mt-1.5 text-center text-[11px] text-[#5E6C84]">{t.check}</p>
      </form>
    </section>
  );
};
