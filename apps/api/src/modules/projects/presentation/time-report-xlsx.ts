import * as ExcelJS from 'exceljs';
import type { ProjectTimeReport, TimeReportGroupRow } from '../domain/services/time-report';

/** Hours with two decimals: what people read in Excel (and can sum). */
const h = (minutes: number) => Math.round((minutes / 60) * 100) / 100;

function sheet(
  wb: ExcelJS.Workbook,
  name: string,
  columns: Array<{ header: string; width: number }>,
  rows: Array<Array<string | number>>,
): void {
  const ws = wb.addWorksheet(name);
  ws.addRow(columns.map((c) => c.header));
  const head = ws.getRow(1);
  head.font = { bold: true };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDFE1E6' } };
  columns.forEach((c, i) => (ws.getColumn(i + 1).width = c.width));
  rows.forEach((r) => ws.addRow(r));
  ws.views = [{ state: 'frozen', ySplit: 1 }];
}

const splitCols = [
  { header: 'Estimate (h)', width: 13 },
  { header: 'Logged (h)', width: 12 },
  { header: 'Remaining (h)', width: 14 },
  { header: 'Development (h)', width: 15 },
  { header: 'QA (h)', width: 10 },
  { header: 'Bug-fix (h)', width: 12 },
];
const split = (r: TimeReportGroupRow) => [
  h(r.estimate_minutes),
  h(r.logged_minutes),
  h(r.remaining_minutes),
  h(r.development_minutes),
  h(r.qa_minutes),
  h(r.bug_fix_minutes),
];

/** Project time report as .xlsx: Issues, Epics, Sprints and People sheets. */
export async function projectTimeReportXlsx(report: ProjectTimeReport, projectName: string): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Vernoxy Pulse';
  wb.title = `${projectName} time report`;
  sheet(
    wb,
    'Issues',
    [{ header: 'Key', width: 16 }, { header: 'Summary', width: 44 }, { header: 'Status', width: 13 }, { header: 'Epic', width: 22 }, { header: 'Sprint', width: 20 }, ...splitCols, { header: 'Over by (h)', width: 12 }],
    report.issues.map((i) => [
      i.task_code,
      i.title,
      i.stage,
      i.epic_name ?? '',
      i.sprint_name ?? 'Backlog',
      ...split({ ...i, id: i.task_id, key: i.task_code, name: i.title, issues: 1 }),
      h(i.over_by_minutes),
    ]),
  );
  sheet(wb, 'Epics', [{ header: 'Epic', width: 30 }, { header: 'Issues', width: 9 }, ...splitCols], report.by_epic.map((e) => [e.key ? `${e.key} ${e.name}` : e.name, e.issues, ...split(e)]));
  sheet(wb, 'Sprints', [{ header: 'Sprint', width: 26 }, { header: 'Issues', width: 9 }, ...splitCols], report.by_sprint.map((s) => [s.name, s.issues, ...split(s)]));
  sheet(
    wb,
    'People',
    [{ header: 'Person', width: 26 }, { header: 'Logged (h)', width: 12 }, { header: 'Development (h)', width: 15 }, { header: 'QA (h)', width: 10 }, { header: 'Bug-fix (h)', width: 12 }],
    report.by_person.map((p) => [p.name, h(p.logged_minutes), h(p.development_minutes), h(p.qa_minutes), h(p.bug_fix_minutes)]),
  );
  return Buffer.from(await wb.xlsx.writeBuffer());
}
