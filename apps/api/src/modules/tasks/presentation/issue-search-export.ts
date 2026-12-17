import * as ExcelJS from 'exceljs';
import type { IssueSearchItem } from '../domain/entities/issue-search.entity';

function csvEscape(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export async function issuesExportXlsx(items: IssueSearchItem[]): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Vernoxy Pulse';
  const ws = wb.addWorksheet('Issues');

  const header = [
    'Key',
    'Type',
    'Summary',
    'Status',
    'Priority',
    'Project',
    'Assignees',
    'Reporter',
    'QA Assignee',
    'Epic',
    'Sprint',
    'Fix Version',
    'Labels',
    'Story Points',
    'Due Date',
    'Created',
    'Updated',
  ];
  ws.addRow(header);
  const head = ws.getRow(1);
  head.font = { bold: true };
  head.fill = {
    type: 'pattern',
    pattern: 'solid',
    fgColor: { argb: 'FFDFE1E6' },
  };

  for (const item of items) {
    ws.addRow([
      item.task_code,
      item.issue_type_label,
      item.title,
      item.stage,
      item.priority,
      item.project_name ? `${item.project_no ?? ''} ${item.project_name}`.trim() : 'Personal',
      item.assignees.map((a) => a.name).join(', '),
      item.reporter_name ?? '',
      item.qa_assignee_name ?? '',
      item.epic_key ? `${item.epic_key} ${item.epic_name ?? ''}`.trim() : '',
      item.sprint_name ?? '',
      item.fix_version_name ?? '',
      item.labels.map((l) => l.name).join(', '),
      item.story_points ?? '',
      item.due_date ?? '',
      item.created_at.slice(0, 10),
      item.updated_at.slice(0, 10),
    ]);
  }

  [14, 12, 44, 14, 11, 24, 24, 18, 18, 22, 18, 16, 20, 12, 13, 13, 13].forEach(
    (w, i) => {
      ws.getColumn(i + 1).width = w;
    },
  );
  ws.views = [{ state: 'frozen', ySplit: 1 }];
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export function issuesExportCsv(items: IssueSearchItem[]): Buffer {
  const header = [
    'Key',
    'Type',
    'Summary',
    'Status',
    'Priority',
    'Project',
    'Assignees',
    'Reporter',
    'QA Assignee',
    'Epic',
    'Sprint',
    'Fix Version',
    'Labels',
    'Story Points',
    'Due Date',
    'Created',
    'Updated',
  ];
  const lines = [header.map(csvEscape).join(',')];
  for (const item of items) {
    const row = [
      item.task_code,
      item.issue_type_label,
      item.title,
      item.stage,
      item.priority,
      item.project_name ? `${item.project_no ?? ''} ${item.project_name}`.trim() : 'Personal',
      item.assignees.map((a) => a.name).join('; '),
      item.reporter_name ?? '',
      item.qa_assignee_name ?? '',
      item.epic_key ? `${item.epic_key} ${item.epic_name ?? ''}`.trim() : '',
      item.sprint_name ?? '',
      item.fix_version_name ?? '',
      item.labels.map((l) => l.name).join('; '),
      item.story_points !== null ? String(item.story_points) : '',
      item.due_date ?? '',
      item.created_at.slice(0, 10),
      item.updated_at.slice(0, 10),
    ];
    lines.push(row.map(csvEscape).join(','));
  }
  return Buffer.from(lines.join('\r\n'), 'utf8');
}
