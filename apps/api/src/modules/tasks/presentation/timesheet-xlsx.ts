import * as ExcelJS from 'exceljs';
import type { Timesheet } from '../domain/services/timesheet';

const h = (minutes: number) => (minutes ? Math.round((minutes / 60) * 100) / 100 : '');

/** Weekly timesheet as .xlsx: one row per issue, one column per day, hours. */
export async function timesheetXlsx(sheet: Timesheet): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Vernoxy Pulse';
  const ws = wb.addWorksheet('Timesheet');
  ws.addRow([`Timesheet: ${sheet.employee_name}, ${sheet.week_start} to ${sheet.week_end} (hours)`]).font = { bold: true, size: 13 };
  ws.addRow([]);
  const header = ['Key', 'Summary', 'Project', ...sheet.days.map((d) => `${d.weekday} ${d.date.slice(5)}`), 'Total'];
  ws.addRow(header);
  const head = ws.getRow(3);
  head.font = { bold: true };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDFE1E6' } };
  sheet.rows.forEach((r) => ws.addRow([r.task_code, r.title, r.project_name ?? '', ...r.minutes.map(h), h(r.total_minutes)]));
  const total = ws.addRow(['', 'Total', '', ...sheet.days.map((d) => h(d.total_minutes)), h(sheet.total_minutes)]);
  total.font = { bold: true };
  [14, 42, 22, ...sheet.days.map(() => 11), 10].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  sheet.days.forEach((d, i) => {
    if (!d.is_non_working) return;
    ws.getColumn(4 + i).eachCell({ includeEmpty: true }, (cell, row) => {
      if (row >= 3) cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF4F5F7' } };
    });
  });
  ws.views = [{ state: 'frozen', ySplit: 3 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}
