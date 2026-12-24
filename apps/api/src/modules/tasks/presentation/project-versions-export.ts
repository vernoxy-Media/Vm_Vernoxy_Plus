import * as ExcelJS from 'exceljs';
import type { ReleaseNotesResult } from '../domain/entities/project-version.entity';

export async function releaseNotesXlsx(notes: ReleaseNotesResult): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Vernoxy Pulse';
  const ws = wb.addWorksheet('Release Notes');

  ws.addRow([
    `Release Notes: ${notes.version.name} (${notes.version.status})`,
    notes.version.release_date ? `Release date: ${notes.version.release_date}` : '',
  ]).font = { bold: true, size: 13 };
  ws.addRow([]);

  const header = ['Type', 'Key', 'Summary', 'Status', 'Priority', 'Story Points', 'Assignees', 'Epic'];
  ws.addRow(header);
  const head = ws.getRow(3);
  head.font = { bold: true };
  head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDFE1E6' } };

  const all = [
    ...notes.groups.story.map((i) => ({ grp: 'Story', item: i })),
    ...notes.groups.task.map((i) => ({ grp: 'Task', item: i })),
    ...notes.groups.bug.map((i) => ({ grp: 'Bug', item: i })),
  ];

  for (const { grp, item } of all) {
    ws.addRow([
      grp,
      item.task_code,
      item.title,
      item.stage,
      item.priority,
      item.story_points ?? '',
      item.assignees.map((a) => a.name).join(', '),
      item.epic_key ? `${item.epic_key} ${item.epic_name ?? ''}`.trim() : '',
    ]);
  }

  [12, 14, 46, 14, 11, 13, 24, 22].forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });
  ws.views = [{ state: 'frozen', ySplit: 3 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}
