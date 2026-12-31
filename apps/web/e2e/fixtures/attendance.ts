import { expect, type Page } from '@playwright/test';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { Client } from 'pg';
import * as dotenv from 'dotenv';
import * as argon2 from 'argon2';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
dotenv.config({ path: path.resolve(ROOT, '.env.test'), override: true });

const PASSWORD = 'PlaywrightReg1!';
export const SHOTS = path.join(ROOT, 'logs/attendance-shots');
/** A run slowed down for a person to watch (PW_SLOW_MO) gets more time */
export const SLOW = Number(process.env.PW_SLOW_MO) ? 4 : 1;
export const SIZES = { desktop: { width: 1440, height: 900 }, tablet: { width: 820, height: 1180 }, phone: { width: 390, height: 844 } };

/** Days from today, Indian calendar */
export const ago = (n: number) => new Date(Date.now() + 330 * 60000 - n * 86400000).toISOString().slice(0, 10);
/** Working days of the last week, newest first */
export const workdays = Array.from({ length: 7 }, (_, i) => ago(i + 1)).filter((d) => new Date(d).getUTCDay() % 6 !== 0);

export async function db<T>(fn: (c: Client) => Promise<T>): Promise<T> {
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL || '';
  if (!new URL(url).pathname.endsWith('_test')) throw new Error('Refusing to seed a non-test DB');
  const c = new Client({ connectionString: url });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

/** The page must never be wider than the screen, at any size */
export async function look(page: Page, name: string) {
  for (const [size, viewport] of Object.entries(SIZES)) {
    await page.setViewportSize(viewport);
    await page.waitForTimeout(350 * SLOW);
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(extra, `${name} is wider than the ${size} screen`).toBeLessThanOrEqual(1);
    // Hidden overflow does not make the page wider, but it cuts controls off: none may lie outside, unless its row scrolls
    const cut = await page.evaluate(() => {
      const scrolls = (el: Element | null): boolean => !!el && el !== document.body && (/(auto|scroll)/.test(getComputedStyle(el).overflowX) || scrolls(el.parentElement));
      return [...document.querySelectorAll<HTMLElement>('main button, main a, main input, main select, [role="dialog"] button, [role="dialog"] input')]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 1 && r.right > document.documentElement.clientWidth + 1 && getComputedStyle(el).visibility !== 'hidden' && !scrolls(el.parentElement?.closest('main *') ?? null);
        })
        .map((el) => el.getAttribute('aria-label') || el.title || el.textContent?.trim() || el.id);
    });
    const open = page.locator('nav[aria-label="Attendance sections"] [aria-current="page"], [aria-label="Attendance settings sections"] [aria-selected="true"]').first();
    if (await open.count()) {
      const box = (await open.boundingBox())!;
      expect(box.x >= 0 && box.x + box.width <= viewport.width, `${name}: the open tab is not in view on the ${size} screen`).toBe(true);
    }
    expect(cut, `${name}: controls cut off on the ${size} screen`).toEqual([]);
    await page.screenshot({ path: path.join(SHOTS, `${name}-${size}.png`) });
  }
  await page.setViewportSize(SIZES.desktop);
}

export interface People {
  id: Record<string, number>;
  email: (who: string) => string;
  password: string;
  login: (page: Page, who: string) => Promise<void>;
}

/** An administrator, a manager and two employees who report to the manager */
export async function seedPeople(prefix: string, names: { admin: string; manager: string; emp: string; emp2: string }): Promise<People> {
  const id: Record<string, number> = {};
  const email: Record<string, string> = {};
  const ts = Date.now();
  const hash = await argon2.hash(PASSWORD, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  await db(async (c) => {
    // People of earlier runs have the same names: they leave first
    await c.query(`UPDATE employees SET status='Inactive', deleted_at=now() WHERE deleted_at IS NULL AND email LIKE $1`, [`${prefix}\\_%@vernoxy.com`]);
    const one = async (sql: string, p: unknown[]) => (await c.query(sql, p)).rows[0];
    const dep = (await one(`SELECT dep_id FROM departments WHERE name='Engineering_E2E' AND deleted_at IS NULL`, [])) ?? (await one(`INSERT INTO departments(name,is_active) VALUES('Engineering_E2E',true) RETURNING dep_id`, []));
    for (const who of ['admin', 'manager', 'emp', 'emp2'] as const) {
      const admin = who === 'admin';
      const role =
        (await one(`SELECT role_id FROM roles WHERE dep_id=$1 AND is_admin=$2 AND deleted_at IS NULL LIMIT 1`, [dep.dep_id, admin])) ??
        (await one(`INSERT INTO roles(role_name,dep_id,is_admin,is_active) VALUES($1,$2,$3,true) RETURNING role_id`, [`${prefix}_${admin}`, dep.dep_id, admin]));
      email[who] = `${prefix}_${who}_${ts}@vernoxy.com`;
      const e = await one(
        `INSERT INTO employees(name,email,mob,dep_id,role_id,status,joining_date,reporting_manager) VALUES($1,$2,$3,$4,$5,'Active','2026-01-01',$6) RETURNING emp_id`,
        [names[who], email[who], `+9194${Math.floor(10000000 + Math.random() * 90000000)}`, dep.dep_id, role.role_id, who.startsWith('emp') ? id.manager : null],
      );
      id[who] = e.emp_id;
      await c.query(`INSERT INTO employee_credentials(emp_id,password_hash) VALUES($1,$2)`, [e.emp_id, hash]);
    }
  });
  return {
    id,
    email: (who) => email[who]!,
    password: PASSWORD,
    login: async (page, who) => {
      await page.context().clearCookies();
      await page.goto('/login');
      await page.evaluate(() => {
        localStorage.clear();
        // In a visible browser the offer to turn on notifications covers the end of the side menu
        localStorage.setItem('pulse:desktop-notifications:dismissed', '1');
      });
      await page.goto('/login');
      await page.fill('#email', email[who]);
      await page.fill('#password', PASSWORD);
      await page.click('button[type="submit"]');
      await expect(page).toHaveURL(/\/(dashboard)?$/, { timeout: 25000 });
    },
  };
}

/** A finished day with a lunch break, or a day without a clock-out when `out` is null */
export async function seedDay(c: Client, empId: number, date: string, from: string, out: string | null, minutes = 0, mode = 'Web') {
  const row = (await c.query(
    `INSERT INTO attendance_days(emp_id,work_date,check_in_at,day_status,source,check_in_mode) VALUES($1,$2,$3,'incomplete','web',$4) RETURNING attendance_id`,
    [empId, date, `${date}T${from}:00+05:30`, mode],
  )).rows[0];
  await c.query(`INSERT INTO attendance_breaks(attendance_id,started_at,ended_at,break_type) VALUES($1,$2,$3,'Lunch Break')`, [row.attendance_id, `${date}T13:00:00+05:30`, `${date}T14:00:00+05:30`]);
  if (out) await c.query(`UPDATE attendance_days SET check_out_at=$2,break_minutes=60,production_minutes=$3,day_status='present' WHERE attendance_id=$1`, [row.attendance_id, `${date}T${out}:00+05:30`, minutes]);
}
