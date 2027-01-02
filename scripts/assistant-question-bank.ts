import * as fs from 'fs';
import * as path from 'path';
import type { Lang, TopicAccess } from '../apps/api/src/modules/assistant/domain/help-topic';
import { HELP_TOPICS } from '../apps/api/src/modules/assistant/domain/topics';

/** Writes docs/assistant-question-bank.md from the questions the assistant uses, so the document is never out of step. */
const WHO: Record<TopicAccess, string> = {
  all: 'Everyone',
  manager: 'Reporting managers, Admin',
  project_manager: 'Project managers, Admin',
  sales: 'Sales department, Admin',
  campaigns: 'Sales department, project managers, Admin',
  admin: 'Admin only',
};
const LANG: Record<Lang, string> = { en: 'English', hi: 'Hindi / Hinglish', gu: 'Gujarati' };
const langs = Object.keys(LANG) as Lang[];
const modules = [...new Set(HELP_TOPICS.map((t) => t.module))];
const count = (l: Lang) => HELP_TOPICS.reduce((n, t) => n + t.questions[l].length, 0);

const out = [
  '# Pulse Assistant: question bank',
  '',
  `${HELP_TOPICS.length} topics and ${langs.reduce((n, l) => n + count(l), 0)} ways of asking: ${langs.map((l) => `${LANG[l]} ${count(l)}`).join(', ')}.`,
  'The assistant answers these without an AI service. It also understands other wordings and typing mistakes of the same question.',
  '',
  'This file is made by `pnpm assistant:questions` from `apps/api/src/modules/assistant/domain/topics`. Change the topics, not this file.',
];
for (const m of modules) {
  out.push('', `## ${m}`);
  for (const t of HELP_TOPICS.filter((x) => x.module === m)) {
    out.push('', `### ${t.questions.en[0]}`, '', `For: ${WHO[t.access]}. Page: \`${t.path}\`.${t.live ? " The answer is the person's own live data." : ''}`, '');
    for (const l of langs) out.push(`- ${LANG[l]}: ${t.questions[l].join(' | ')}`);
    if (!t.live) out.push('', ...langs.map((l) => `> ${t.answer[l]}`).flatMap((x, i) => (i ? ['>', x] : [x])));
  }
}
const file = path.resolve(__dirname, '../docs/assistant-question-bank.md');
fs.writeFileSync(file, out.join('\n') + '\n');
console.log(out[2]);
