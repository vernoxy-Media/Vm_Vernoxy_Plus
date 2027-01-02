import * as fs from 'fs';
import * as path from 'path';
import { canSeeTopic, Lang, Viewer } from './help-topic';
import { QuestionMatcher, detectLang } from './question-matcher';
import { HELP_TOPICS } from './topics';

const LANGS: Lang[] = ['en', 'hi', 'gu'];
const bold = (s: string) => [...s.matchAll(/\*\*(.+?)\*\*/g)].map((m) => m[1]);

describe('help topics', () => {
  it('have unique ids, and questions and an answer in every language', () => {
    expect(new Set(HELP_TOPICS.map((t) => t.id)).size).toBe(HELP_TOPICS.length);
    for (const t of HELP_TOPICS) {
      for (const l of LANGS) {
        expect(t.questions[l].length).toBeGreaterThanOrEqual(2);
        expect(t.answer[l].length).toBeGreaterThan(5);
      }
    }
  });

  it('name the same buttons in every language', () => {
    for (const t of HELP_TOPICS) {
      const en = new Set(bold(t.answer.en));
      for (const l of ['hi', 'gu'] as const) expect({ id: t.id, l, names: [...new Set(bold(t.answer[l]))].sort() }).toEqual({ id: t.id, l, names: [...en].sort() });
    }
  });

  it('name only buttons and pages that are in the web app', () => {
    const walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : /\.tsx?$/.test(e.name) ? [path.join(d, e.name)] : []));
    const web = walk(path.resolve(__dirname, '../../../../../web/src')).map((f) => fs.readFileSync(f, 'utf8')).join('\n').replace(/&amp;/g, '&').toLowerCase();
    const missing = new Set<string>();
    for (const t of HELP_TOPICS) for (const b of bold(t.answer.en)) for (const part of b.split(' > ')) if (part.length > 1 && !web.includes(part.toLowerCase())) missing.add(`${t.id}: ${part}`);
    expect([...missing]).toEqual([]);
  });

  it('open pages that exist', () => {
    const app = fs.readFileSync(path.resolve(__dirname, '../../../../../web/src/app/App.tsx'), 'utf8');
    const routes = [...app.matchAll(/path="([^"]+)"/g)].map((m) => m[1]);
    const lists = app.match(/\[[^\]]*'\/messenger'[^\]]*\]/)?.[0] ?? '';
    for (const t of HELP_TOPICS) {
      const p = t.path.split('?')[0];
      const found = lists.includes(`'${p}'`) || routes.some((r) => r !== '*' && new RegExp(`^${r.replace(/:\w+/g, '[^/]+')}$`).test(p));
      expect({ id: t.id, p, found }).toEqual({ id: t.id, p, found: true });
    }
  });

  it('are shown only to the people who can open the screen', () => {
    const staff: Viewer = { emp_id: 1, is_admin: false, is_manager: false, is_project_manager: false, is_sales: false, is_qa: false };
    expect(canSeeTopic('all', staff)).toBe(true);
    for (const a of ['manager', 'project_manager', 'sales', 'campaigns', 'admin'] as const) {
      expect(canSeeTopic(a, staff)).toBe(false);
      expect(canSeeTopic(a, { ...staff, is_admin: true })).toBe(true);
    }
    expect(canSeeTopic('campaigns', { ...staff, is_project_manager: true })).toBe(true);
    expect(canSeeTopic('sales', { ...staff, is_project_manager: true })).toBe(false);
    expect(canSeeTopic('admin', { ...staff, is_manager: true, is_sales: true, is_project_manager: true })).toBe(false);
  });
});

describe('question matcher', () => {
  const matcher = new QuestionMatcher(HELP_TOPICS);

  it('finds the topic of every question in the list', () => {
    const wrong: string[] = [];
    for (const t of HELP_TOPICS) for (const q of Object.values(t.questions).flat()) {
      const top = matcher.rank(q)[0];
      if (top?.topic.id !== t.id) wrong.push(`${q} -> ${top?.topic.id} (should be ${t.id})`);
    }
    expect(wrong).toEqual([]);
  });

  // None of these is in the list: this is how people really type
  const NEW_WORDS: Array<[string, string]> = [
    ['how many leave remaining for me', 'leave-balance'],
    ['meri chhutti kitni bachi h', 'leave-balance'],
    ['mari raja ketli baki', 'leave-balance'],
    ['leave lena hai kaise apply kare', 'apply-leave'],
    ['mujhe kal chutti chahiye', 'apply-leave'],
    ['password change karna hai', 'change-password'],
    ['pasword bhool gaya hu', 'forgot-password'],
    ['salary slip kaha milegi', 'salary-slip'],
    ['mari pagar slip joie che', 'salary-slip'],
    ['attendnce regularize kaise karu', 'regularize'],
    ['punch out karna bhool gaya', 'regularize'],
    ['aaj ke mere task', 'my-tasks'],
    ['expense claim kaise kare', 'add-expense'],
    ['complaint karni hai', 'raise-complaint'],
    ['lunch break start', 'break'],
    ['work from home request', 'wfh'],
    ['timesheet fill karna hai', 'log-time'],
    ['mari raja approve thai', 'leave-status'],
    ['naya task banana hai', 'create-task'],
    ['group chat banana hai', 'create-group'],
    ['મારે રજા જોઈએ છે', 'apply-leave'],
    ['मुझे सैलरी स्लिप चाहिए', 'salary-slip'],
    ['which bug is my running bug ?', 'running-timer'],
    ['chalu bug konsa he mera', 'running-timer'],
    ['current running task', 'running-timer'],
    ['maro running task kayo che', 'running-timer'],
    ['mere bugs', 'my-bugs'],
    ['show my bugs', 'my-bugs'],
    ['agli meeting kab hai', 'my-meetings'],
    ['next holiday kab hai', 'holidays'],
    ['mera manager kaun hai', 'my-details'],
    ['mere projects dikhao', 'my-projects'],
  ];
  it.each(NEW_WORDS)('"%s" is about %s', (q, id) => {
    expect(matcher.rank(q, 3).map((m) => m.topic.id)).toContain(id);
  });

  it('is sure about most of them, and never sure about the wrong topic', () => {
    const sure = NEW_WORDS.map(([q, id]) => ({ q, id, got: matcher.sure(matcher.rank(q))?.id }));
    expect(sure.filter((s) => s.got && s.got !== s.id)).toEqual([]);
    expect(sure.filter((s) => s.got).length / sure.length).toBeGreaterThan(0.6);
  });

  it.each(['what is the capital of france', 'write a python program', 'tell me a joke', 'cricket score', 'salary of Rahul', 'notice period kitna hai', 'भारत का प्रधानमंत्री कौन है'])('is not sure about "%s"', (q) => {
    expect(matcher.sure(matcher.rank(q))).toBeNull();
  });

  it.each([['Meri kitni leave bachi hai?', 'hi'], ['मेरी छुट्टी', 'hi'], ['મારી રજા', 'gu'], ['mari ketli raja baki che', 'gu'], ['How many leaves do I have?', 'en']] as Array<[string, Lang]>)('"%s" is %s', (q, l) => {
    expect(detectLang(q)).toBe(l);
  });
});
