import type { WorkFilter } from './live-tools';
import { words } from './question-matcher';

/** What can be read from a question without an AI service: a key such as VP-8, a project's name, and words such as "overdue". */

const HOW_TO =
  /\b(how (do|to|can|should)|kaise|kese|kevi rite|kai rite|where (do|can|is|are)|kahan|kaha|kya thi|(karna|karni|karne|lena|lagana|banana|badalna) (hai|he|h)|chahiye|karv[uioa] (che|chhe)|joie|i want to|i need to|steps?|why|kyu|kyun|cannot|can not|not (working|opening|able))\b|^(start|reopen|add|create|submit|download|cancel|change|update|make|give|assign|approve|export|import|delete|edit)\b|कैसे|कहां|कहाँ|करना है|करनी है|चाहिए|કેવી રીતે|ક્યાં|કરવું છે|કરવો છે|જોઈએ/iu;

/** "How do I start a bug?" wants a guide. "Which bug is running?" wants the data. */
export const isHowTo = (question: string): boolean => HOW_TO.test(question);

export const keyIn = (question: string): string | null => question.match(/(?<![\w-])[A-Za-z][A-Za-z0-9]{1,9}-(?:\d{4}-)?\d{1,6}(?![\w-])/)?.[0].toUpperCase() ?? null;

const FILTERS: Array<[RegExp, WorkFilter]> = [
  [/\b(overdue|late|delayed|deadline (miss|cross)\w*|mod[aiu])\b|मोड|લેટ|મોડા/iu, 'overdue'],
  [/\bdue (today|aaj|aaje)|(today|aaj|aaje|આજે|आज) due\b/iu, 'today'],
  [/\b(this|is|aa) (week|hafte|hafta|athvadi\w*)\b|इस हफ्ते|આ અઠવાડિ/iu, 'week'],
  [/\bcritical\b/iu, 'critical'],
  [/\b(high|urgent|important|zaroori|jaruri)\b/iu, 'high'],
  [/\bmedium\b/iu, 'medium'],
  [/\blow\b/iu, 'low'],
  [/\b(not started|to ?do|start nahi)\b/iu, 'not_started'],
  [/\bin progress\b|\bprogress (me|ma)\b/iu, 'in_progress'],
  [/\b(in|ready for) (qa|testing)\b|\b(qa|testing) (me|ma)\b/iu, 'in_qa'],
  [/\b(on )?hold\b/iu, 'hold'],
  [/\b(waiting for approval|approval (me|ma))\b/iu, 'approval'],
  [/\b(done|completed|finished|closed|khatam|poore|pura)\b/iu, 'done'],
  [/\b(story|stories)\b/iu, 'story'],
];
export const filtersIn = (question: string): WorkFilter[] => FILTERS.filter(([re]) => re.test(question)).map(([, f]) => f);
export const withoutFilters = (question: string): string => FILTERS.reduce((q, [re]) => q.replace(re, ' '), question).replace(/\bpriority\b/i, filtersIn(question).length ? ' ' : 'priority');

const plain = (s: string) => s.normalize('NFC').toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
/** What may stand beside a project's name when the question is about that project itself. */
const ABOUT = new Set(('project bug task epic epics story stories status howmany remaining today me who when finish running open close closed deadline progress manager pm member members details detail info list ' +
  'overdue late critical high medium low hold qa testing due week total all sab badha update this about now abhi kaunsa').split(' '));

/** The project the question names, when nothing else in the question could mean something different. */
export function projectIn(question: string, names: string[]): { name: string; about: 'project' | 'tasks' | 'bugs' | 'epics'; filters: WorkFilter[] } | null {
  const asked = plain(question);
  const hit = names
    .map((name) => ({ name, parts: plain(name) }))
    .filter(({ parts }) => parts.join('').length >= 4 && asked.some((_, i) => parts.every((p, k) => asked[i + k] === p)))
    .sort((a, b) => b.parts.length - a.parts.length)[0];
  if (!hit) return null;
  const others = asked.join(' ').replace(hit.parts.join(' '), ' ');
  const rest = words(others);
  if (!rest.every((w) => ABOUT.has(w))) return null;
  // A project called "Attendance" or "Website": only when the question says it is a project
  const common = hit.parts.length === 1 && words(hit.name).some((w) => COMMON.has(w));
  if (common && !rest.includes('project')) return null;
  return { name: hit.name, about: rest.includes('bug') ? 'bugs' : /\bepics?\b/.test(others) ? 'epics' : rest.includes('task') || /\bstor(y|ies)\b/.test(others) ? 'tasks' : 'project', filters: filtersIn(others) };
}
const COMMON = new Set('leave attendance salary payroll expense complaint task team report project bug company employee timesheet license message group meeting notification profile review policy article lead client followup quotation campaign call candidate shift sales website support calendar performance recruitment'.split(' '));
