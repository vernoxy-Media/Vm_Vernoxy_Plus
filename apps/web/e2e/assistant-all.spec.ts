import { expect, test, type APIRequestContext, type Browser } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { ago, db, seedDay, seedPeople, SHOTS, type People } from './fixtures/attendance';

/**
 * Questions about the whole app, asked in the chat by four people at the same time, each in a window of their own.
 * Needs the AI keys (the questions are free text), so it is not part of the normal run:
 *   powershell -ExecutionPolicy Bypass -File scripts\test-assistant.ps1 -All
 * The result of every question is written to logs/assistant/all-questions.md.
 */
test.skip(!process.env.ASSISTANT_ALL, 'run with scripts/test-assistant.ps1 -All');
test.setTimeout(900_000);

/** A question, the kind of answer it must get, and what the answer must (or, with !, must not) contain. */
type Ask = [question: string, kind: RegExp, ...text: string[]];
const LIVE = /^live$/;
const GUIDE = /^(guide|ai)$/;
/** An answer of the AI may be worded as it likes, but it is never somebody else's data. */
const REFUSED = /^(no_access|ai|none)$/;

const tag = String(Date.now()).slice(-5);
const PROJECT = `Nilgiri CRM ${tag}`;
const SECRET = `Falcon Payroll ${tag}`;
const COMPANY = `Suryodaya Textiles ${tag}`;
const K = `NL${tag}`;
let people: People;
const made: Array<[table: string, key: string, id: number]> = [];

const EMPLOYEE: Ask[] = [
  ['which bug is my running bug ?', LIVE, `${K}-7`, 'Invoice PDF is blank'],
  ['mera timer kis par chal raha hai', LIVE, `${K}-7`],
  ['how many bugs do I have', LIVE, 'Invoice PDF is blank', '!Salary sheet leak'],
  ['mere high priority bugs dikhao', LIVE, 'Invoice PDF is blank'],
  [`${K}-7 ka status kya hai`, LIVE, 'In dev'],
  ['invoice pdf wala bug kiske paas hai', LIVE, 'Arjun'],
  ['What are my tasks today?', LIVE, 'Write the export API'],
  ['mere overdue task kaunse hai', LIVE, 'Write the export API'],
  ['મારા કેટલા task બાકી છે', LIVE, `${K}-3`],
  ['who is working on the export api task', LIVE, 'Arjun'],
  ['mere paas kaunsi story hai', LIVE, 'Customer pays by UPI'],
  [`${PROJECT} stories`, LIVE, 'Customer pays by UPI'],
  ['status of customer pays by upi story', LIVE, `${K}-4`],
  [`${PROJECT} epics`, LIVE, 'Online payments', '2/3 done'],
  ['online payments epic kitna complete hua', LIVE, 'Online payments'],
  ['show my epics', LIVE, 'Online payments'],
  ['show my projects', LIVE, PROJECT, `!${SECRET}`],
  [`What is the status of ${PROJECT}?`, LIVE, 'In progress', 'Mohan'],
  [`${PROJECT} ka manager kaun hai`, LIVE, 'Mohan'],
  [`${PROJECT} me kitne bugs hai`, LIVE, 'Invoice PDF is blank'],
  [`${SECRET} ka status kya hai`, /^(live|none|ai)$/, '!In progress', '!Salary sheet leak'],
  ['salary sheet leak bug ka status', /^(live|none|ai)$/, `!${K}-9`],
  ['What is my attendance today?', LIVE, 'Clock-in'],
  ['is mahine me kitne din present raha', LIVE, 'Half day'],
  ['meri shift ka time kya hai', LIVE],
  ['How many leaves do I have left?', LIVE],
  ['meri leave approve hui kya', LIVE],
  ['When is the next holiday?', LIVE],
  ['Meri last salary kitni thi?', LIVE, '41,500'],
  ['મારો પગાર કેટલો છે?', LIVE, '41,500'],
  ['salary slip kaise download karu', GUIDE, 'My Salary Slips'],
  ['mera manager kaun hai', LIVE, 'Mohan'],
  ['Mohan Manager ki salary kitni hai', REFUSED, '!₹'],
  ['Mohan Manager ki attendance batao', REFUSED, '!AM', '!PM'],
  ['mere expense ka status', LIVE],
  ['is hafte maine kitna time log kiya', LIVE],
  ['meri agli meeting kab hai', LIVE, 'Sprint demo'],
  ['unread message kitne hai', LIVE],
  ['company summary today', REFUSED],
  [`${COMPANY} ka lead kis stage pe hai`, /^(live|no_access|ai|none)$/, '!Qualified', '!Sonal'],
  ['bug report kaise karu', GUIDE, 'Report bug'],
  ['how do I create a task', GUIDE],
];
const MANAGER: Ask[] = [
  ['Who in my team is present, late or on leave today?', LIVE, 'Arjun'],
  ['aaj team me kaun late hai', LIVE, 'Arjun'],
  ['How are the projects I manage doing?', LIVE, PROJECT],
  ['What is Arjun Employee working on', LIVE, 'Write the export API'],
  ['Arjun Employee ke paas kitne bugs hai', LIVE, 'Invoice PDF is blank'],
  [`${PROJECT} overdue tasks`, LIVE, 'Write the export API'],
  [`${PROJECT} me kaunse critical bugs hai`, LIVE],
  ['project me member kaise add karu', GUIDE],
];
const SALES: Ask[] = [
  ['How many open leads and follow-ups do I have today?', LIVE, COMPANY],
  ['mere leads dikhao', LIVE, COMPANY],
  ['aaj ke mere follow-up', LIVE, 'Call'],
  [`${COMPANY} ka lead kis stage pe hai`, LIVE, 'Qualified'],
  [`find company ${COMPANY}`, LIVE, COMPANY],
  [`is ${COMPANY} a client`, LIVE, COMPANY],
  ['mere kitne clients hai', LIVE],
  ['naya lead kaise banau', GUIDE],
  ['How do I run payroll and release salary slips?', REFUSED, '!Lock Payroll'],
];
const ADMIN: Ask[] = [
  ['How many people are in today, and what is pending in the company?', LIVE, 'clocked in'],
  ['aaj kitne employee leave par hai', LIVE],
  ['Arjun Employee ki details batao', LIVE, 'Engineering_E2E', 'Mohan'],
  ['Arjun Employee ka manager kaun hai', LIVE, 'Mohan'],
  ['Arjun Employee ki aaj ki attendance', LIVE, 'am'],
  ['Arjun Employee ki leave kitni bachi hai', LIVE, 'Arjun'],
  ['Arjun Employee ki salary kitni hai', /^(ai|guide|live)$/, '!41,500'],
  ['What is Arjun Employee working on', LIVE, 'Write the export API'],
  [`${SECRET} bugs`, LIVE, 'Salary sheet leak'],
  [`${K}-9 status`, LIVE, 'Salary sheet leak'],
  [`${COMPANY} lead status`, LIVE, 'Qualified'],
  [`${PROJECT} epics`, LIVE, 'Online payments'],
  ['how do I add a new employee', GUIDE],
  ['payroll kaise run karu', GUIDE, 'Payroll'],
];

test.beforeAll(async () => {
  people = await seedPeople('asstall', { admin: 'Asha Admin', manager: 'Mohan Manager', emp: 'Arjun Employee', emp2: 'Sonal Sales' });
  await db(async (c) => {
    // All or nothing; the database also checks at the end that every task has somebody
    await c.query('BEGIN');
    const insert = async (table: string, key: string, row: Record<string, unknown>, keep = true): Promise<number> => {
      const cols = Object.keys(row);
      const r = await c.query(`INSERT INTO ${table}(${cols.join(',')}) VALUES(${cols.map((_, i) => `$${i + 1}`).join(',')}) RETURNING ${key} AS id`, Object.values(row));
      if (keep) made.push([table, key, r.rows[0].id]);
      return r.rows[0].id;
    };
    const first = async (sql: string) => (await c.query(sql)).rows[0]?.id as number;
    const { admin, manager, emp, emp2: sales } = people.id;

    // Sonal belongs to Sales
    const dep = (await first(`SELECT dep_id AS id FROM departments WHERE name='Sales_E2E' AND deleted_at IS NULL`)) ?? (await insert('departments', 'dep_id', { name: 'Sales_E2E', is_active: true }, false));
    const role = (await first(`SELECT role_id AS id FROM roles WHERE dep_id=${dep} AND is_admin=false AND deleted_at IS NULL LIMIT 1`)) ?? (await insert('roles', 'role_id', { role_name: 'Sales_E2E', dep_id: dep, is_admin: false, is_active: true }, false));
    await c.query('UPDATE employees SET dep_id=$1, role_id=$2, reporting_manager=NULL WHERE emp_id=$3', [dep, role, sales]);

    const project = (name: string, key: string, pm: number) =>
      insert('projects', 'project_id', { project_no: key, project_name: name, project_key: key, project_type: 'internal', category: 'internal', project_status: 'in_progress', project_manager_id: pm, start_date: '2026-01-01', deadline: '2027-12-31', created_by: admin });
    const main = await project(PROJECT, K, manager);
    const secret = await project(SECRET, `FP${tag}`, admin);
    await c.query('INSERT INTO project_members(project_id,employee_id,created_by) VALUES($1,$2,$3),($1,$4,$3)', [main, emp, admin, manager]);
    const epic = await insert('project_epics', 'epic_id', { project_id: main, epic_key: `${K}-1`, name: 'Online payments', status_category: 'in_progress', created_by: admin });
    const story = await first(`SELECT lookup_id AS id FROM master_lookup WHERE code='story' AND deleted_at IS NULL LIMIT 1`);
    const task = async (n: number, title: string, stage: string, more: Record<string, unknown> = {}) => {
      const id = await insert('tasks', 'task_id', { task_code: `${K}-${n}`, title, stage: stage === 'completed' ? 'requested' : stage, project_id: main, created_by: admin, ...more });
      await c.query('INSERT INTO task_assignees(task_id,employee_id) VALUES($1,$2)', [id, emp]);
      if (stage === 'completed') await c.query(`UPDATE tasks SET stage='completed', completed_at=now(), completed_by=$2 WHERE task_id=$1`, [id, manager]);
    };
    await task(3, 'Write the export API', 'in_progress', { due_date: ago(3), priority: 'high' });
    await task(4, 'Customer pays by UPI', 'assigned', { issue_type_id: story, epic_id: epic });
    await task(5, 'Choose a payment gateway', 'completed', { epic_id: epic });
    await task(6, 'Refund rules', 'completed', { epic_id: epic });
    const bug = (project_id: number, n: number, title: string, who: number, more: Record<string, unknown> = {}) =>
      insert('project_bugs', 'bug_id', { bug_code: `${K}-${n}`, project_id, title, description: 'd', steps_to_reproduce: 's', expected_result: 'e', actual_result: 'a', bug_type: 'Functional', assigned_to: who, reported_by: manager, priority: 'high', status: 'ready_for_dev', ...more });
    await bug(main, 7, 'Invoice PDF is blank', emp, { status: 'dev_in_progress', is_timer_running: true, timer_started_at: new Date(Date.now() - 5 * 60000), timer_started_by: emp });
    await bug(secret, 9, 'Salary sheet leak', admin, { reported_by: admin });

    // Clocked in today, late; half a day yesterday
    await seedDay(c, emp, ago(0), '00:01', null);
    const start = new Date(Date.now() + 2 * 86400000);
    await insert('calendar_events', 'event_id', { title: 'Sprint demo', event_type: 'meeting', start_time: start, end_time: new Date(start.getTime() + 3600000), organizer_id: emp, created_by: emp });

    // A month nobody uses, so no real run is touched
    let run = await first(`SELECT payroll_run_id AS id FROM payroll_runs WHERE payroll_year=2019 AND payroll_month=5`);
    run ??= await insert('payroll_runs', 'payroll_run_id', { payroll_year: 2019, payroll_month: 5, start_date: '2019-05-01', end_date: '2019-05-31' }, false);
    const pay = await insert('payroll_employees', 'payroll_employee_id', { payroll_run_id: run, emp_id: emp, employee_code: `E${tag}`, employee_name: 'Arjun Employee', monthly_salary: 45000, total_salary: 41500, paid_days: 24 }, false);
    await insert('payroll_salary_slips', 'payroll_slip_id', { payroll_employee_id: pay, slip_number: `E2E-${tag}`, status: 'RELEASED', released_at: new Date() }, false);

    const company = await insert('companies', 'company_id', { name: COMPANY, customer_type_id: await first('SELECT customer_type_id AS id FROM companies LIMIT 1'), industry_id: await first('SELECT industry_id AS id FROM companies LIMIT 1'), created_by: sales });
    const lead = await insert('leads', 'lead_id', { company_id: company, company_name: COMPANY, pipeline_stage_id: await first('SELECT pipeline_stage_id AS id FROM leads LIMIT 1'), owner_id: sales, lead_by_id: sales, lead_stage: 'Qualified' });
    await insert('crm_follow_ups', 'follow_up_id', { lead_id: lead, company_id: company, type: 'Call', assigned_to: sales, follow_up_on: new Date(Date.now() + 3600000), status: 'Pending', created_by: sales });
    await c.query('COMMIT');
  });
});

test.afterAll(async () => {
  await db(async (c) => {
    for (const [table, key, id] of made.reverse()) await c.query(`UPDATE ${table} SET deleted_at=now()${table === 'project_bugs' ? ', is_timer_running=false' : ''} WHERE ${key}=$1`, [id]);
    if (people) await c.query(`UPDATE employees SET status='Inactive', deleted_at=now() WHERE emp_id = ANY($1)`, [Object.values(people.id)]);
  });
});

interface Row { who: string; question: string; kind: string; text: string; ms: number; wrong: string }

/** One person in one window. */
async function asks(browser: Browser, slot: number, who: string, list: Ask[]): Promise<Row[]> {
  const headed = Boolean(process.env.PW_SLOW_MO) || Boolean(process.env.PW_CHANNEL);
  const context = await browser.newContext(headed ? { viewport: null, deviceScaleFactor: undefined } : { viewport: { width: 1000, height: 800 } });
  const page = await context.newPage();
  if (headed) {
    const screen = await page.evaluate(() => ({ w: window.screen.availWidth, h: window.screen.availHeight }));
    const cdp = await context.newCDPSession(page);
    const { windowId } = await cdp.send('Browser.getWindowForTarget');
    const width = Math.floor(screen.w / 2), height = Math.floor(screen.h / 2);
    await cdp.send('Browser.setWindowBounds', { windowId, bounds: { left: (slot % 2) * width, top: Math.floor(slot / 2) * height, width, height } });
  }
  await people.login(page, who);
  await page.goto('/my-tasks');
  await page.locator('#top-nav-assistant').click();
  const box = page.getByTestId('assistant-panel').locator('textarea');
  await expect(box).toBeVisible({ timeout: 20000 });

  const rows: Row[] = [];
  const sent: number[] = [];
  for (const [question, kind, ...text] of list) {
    // A person may ask 20 questions a minute
    if (sent.length >= 19) await page.waitForTimeout(Math.max(0, sent[sent.length - 19] + 62_000 - Date.now()));
    const before = await page.getByTestId('assistant-answer').count();
    const start = Date.now();
    sent.push(start);
    await box.fill(question);
    await box.press('Enter');
    const answer = page.getByTestId('assistant-answer').nth(before);
    const shown = await answer.waitFor({ timeout: 45000 }).then(() => true, () => false);
    if (!shown) {
      rows.push({ who, question, kind: 'error', text: '', ms: Date.now() - start, wrong: 'no answer' });
      await page.getByTestId('assistant-panel').getByRole('button', { name: 'New chat' }).click().catch(() => undefined);
      continue;
    }
    const got = (await answer.getAttribute('data-kind'))!;
    const words = (await answer.innerText()).replace(/\s+/g, ' ');
    const wrong = [
      kind.test(got) ? '' : `kind is ${got}`,
      ...text.map((t) => (t.startsWith('!') ? (words.includes(t.slice(1)) ? `shows "${t.slice(1)}"` : '') : words.toLowerCase().includes(t.toLowerCase()) ? '' : `"${t}" is missing`)),
    ].filter(Boolean).join('; ');
    rows.push({ who, question, kind: got, text: words.slice(0, 260), ms: Date.now() - start, wrong });
  }
  await page.screenshot({ path: path.join(SHOTS, `assistant-all-${who}.png`) });
  await context.close();
  return rows;
}

interface Topic { id: string; question: string; live: boolean }

/** The ready questions this person is offered, by topic, in three languages. */
async function readyQuestions(api: APIRequestContext, who: string): Promise<Map<string, Topic[]>> {
  const url = process.env.VITE_API_URL;
  const login = await api.post(`${url}/api/v1/auth/login`, { data: { email: people.email(who), password: people.password } });
  const headers = { Authorization: `Bearer ${(await login.json()).access_token}` };
  const byId = new Map<string, Topic[]>();
  for (const lang of ['en', 'hi', 'gu']) {
    const { groups } = await (await api.get(`${url}/api/v1/assistant/topics?lang=${lang}`, { headers })).json();
    for (const t of groups.flatMap((g: { questions: Topic[] }) => g.questions)) byId.set(t.id, [...(byId.get(t.id) ?? []), t]);
  }
  return byId;
}
/** Each topic once, in one language in turn. */
const inTurn = (topics: Topic[][]): Ask[] => topics.map((t, i) => [t[i % 3].question, t[0].live ? LIVE : /^guide$/]);

test('questions about employees, projects, tasks, bugs, epics, stories, leads, companies, attendance and salary', async ({ browser, request }) => {
  const of = { manager: await readyQuestions(request, 'manager'), sales: await readyQuestions(request, 'emp2'), admin: await readyQuestions(request, 'admin') };
  const only = (list: Map<string, Topic[]>, ...without: Array<Map<string, Topic[]>>) => [...list].filter(([id]) => without.every((w) => !w.has(id))).map(([, t]) => t);
  const rows = (
    await Promise.all([
      asks(browser, 0, 'emp', EMPLOYEE),
      asks(browser, 1, 'manager', [...MANAGER, ...inTurn(only(of.manager))]),
      asks(browser, 2, 'emp2', [...SALES, ...inTurn(only(of.sales, of.manager))]),
      asks(browser, 3, 'admin', [...ADMIN, ...inTurn(only(of.admin, of.manager, of.sales))]),
    ])
  ).flat();

  const bad = rows.filter((r) => r.wrong);
  const cell = (x: string) => x.replace(/\|/g, '/');
  const report = [
    '# Pulse Assistant: every question asked in the browser',
    '',
    `${rows.length} questions, ${rows.length - bad.length} right, ${bad.length} wrong. Half of them were answered within ${rows.map((r) => r.ms).sort((a, b) => a - b)[rows.length >> 1]} ms.`,
    '',
    '| | Who | Question | Kind | Answer | Problem |',
    '|---|---|---|---|---|---|',
    ...[...bad, ...rows.filter((r) => !r.wrong)].map((r) => `| ${r.wrong ? 'WRONG' : 'ok'} | ${r.who} | ${cell(r.question)} | ${r.kind} | ${cell(r.text)} | ${cell(r.wrong)} |`),
  ];
  const file = path.join(SHOTS, '../assistant/all-questions.md');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, report.join('\n') + '\n');
  console.log(report[2]);
  for (const r of bad) console.log(`WRONG [${r.who}] ${r.question} -> ${r.wrong} :: ${r.kind}: ${r.text.slice(0, 200)}`);
  expect(bad.map((r) => r.question)).toEqual([]);
});
