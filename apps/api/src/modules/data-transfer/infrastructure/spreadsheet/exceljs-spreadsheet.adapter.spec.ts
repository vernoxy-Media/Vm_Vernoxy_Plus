import * as ExcelJS from 'exceljs';
import { ExcelJsSpreadsheetAdapter } from './exceljs-spreadsheet.adapter';

describe('ExcelJsSpreadsheetAdapter date cell reading', () => {
  const adapter = new ExcelJsSpreadsheetAdapter();

  it('reads real Excel date cells as DD/MM/YYYY with no timezone shift', async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Companies');
    ws.addRow(['Name', 'Date']);
    ws.addRow(['Acme', new Date(Date.UTC(2026, 5, 5))]); // 05/06/2026
    ws.addRow(['Beta', new Date(Date.UTC(2026, 11, 31))]); // 31/12/2026
    ws.addRow(['Gamma', new Date(Date.UTC(2028, 1, 29))]); // 29/02/2028

    // Set Excel date number formats on the cells
    ws.getCell('B2').numFmt = 'mm/dd/yyyy';
    ws.getCell('B3').numFmt = 'dd-mmm-yyyy';
    ws.getCell('B4').numFmt = 'yyyy-mm-dd';

    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    const parsed = await adapter.parseWorkbook(buffer, 'xlsx');
    const rows = parsed.sheets.get('Companies') ?? [];

    expect(rows).toHaveLength(3);
    expect(rows[0].cells.date).toBe('05/06/2026');
    expect(rows[1].cells.date).toBe('31/12/2026');
    expect(rows[2].cells.date).toBe('29/02/2028');
  });
});
