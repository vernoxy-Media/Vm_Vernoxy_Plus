import * as ExcelJS from 'exceljs';
import { formatYmdToDDMMYYYY, formatYmdToFilenameDate } from '../../../data-transfer/public-api';
import { SalesActor } from '../ports/sales-access-policy.port';
import { SalesRightsUseCases } from './rights.use-cases';
import { CompanyCallExcelPort, SalesReportCallCounts, SalesReportCallRecord, SalesReportCallStatus, SalesReportRepositoryPort } from '../ports/sales-report.repository.port';
import {
  buildCompanyCallRows,
  CompanyCallAttempt,
  CompanyCallRow,
  CompanyCallView,
  viewCompanyCallRows,
} from '../../domain/services/company-call-report.service';
import { FieldValidationError } from '../../domain/errors/sales.errors';
import { OUTCOMES } from '../../domain/services/activity-validator.service';
import { buildSalesReport, istDayBoundary, SalesReport } from '../../domain/services/sales-report.service';

export interface SalesReportQuery {
  /** YYYY-MM-DD, first day of the period. */
  from?: string;
  /** YYYY-MM-DD, last day of the period. */
  to?: string;
  /** "me", "all" or an employee id. A Sales User always gets their own leads whatever is asked. */
  lead_by?: string;
  /** "all" or a campaign id. Narrows the report to the companies in that campaign. */
  campaign_id?: string;
}

/** Stands for received calls whose outcome is empty or not on the Call Outcome list. */
export const OUTCOME_NOT_RECORDED = 'Not recorded';

export interface SalesReportResult extends SalesReport {
  calls: SalesReportCallCounts;
  received_outcomes: Array<{ outcome: string; count: number }>;
}

/** The Sales Reports page: the Admin sees every lead, a Sales User sees only their own. */
export class SalesReportUseCases {
  constructor(
    private readonly repo: SalesReportRepositoryPort,
    private readonly excel: CompanyCallExcelPort,
    private readonly rights: SalesRightsUseCases,
  ) {}

  /** One row per company with at least one received call in the period, searched and sorted. */
  async companyCalls(query: SalesReportQuery, view: CompanyCallView, actor: SalesActor): Promise<{ items: CompanyCallRow[] }> {
    const { period, personId, campaignId } = this.filters(query, actor);
    const attempts = await this.repo.callAttempts(period, { personId, campaignId });
    return { items: viewCompanyCallRows(buildCompanyCallRows(attempts), view) };
  }

  /** The same rows, in the same order, as an Excel file. */
  async exportCompanyCalls(query: SalesReportQuery, view: CompanyCallView, actor: SalesActor) {
    await this.rights.require(actor, 'export');
    const { items } = await this.companyCalls(query, view, actor);
    return {
      buffer: await this.excel.build(items),
      filename: `company-wise-calls-${query.from ? formatYmdToFilenameDate(query.from) : 'all'}-${query.to ? formatYmdToFilenameDate(query.to) : 'today'}.xlsx`,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  /** A company's call history under the same date, Sales User and campaign filters as the report. */
  async companyCallHistory(query: SalesReportQuery, companyId: number, actor: SalesActor): Promise<{ items: CompanyCallAttempt[] }> {
    const { period, personId, campaignId } = this.filters(query, actor);
    return { items: await this.repo.companyCallHistory(companyId, period, { personId, campaignId }) };
  }

  /** Export the full sales report summary as a cleanly formatted multi-sheet Excel workbook. */
  async exportSummary(
    query: SalesReportQuery,
    actor: SalesActor,
  ): Promise<{ buffer: Buffer; filename: string; contentType: string }> {
    await this.rights.require(actor, 'export');
    const report = await this.summary(query, actor);
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Vernoxy Pulse';
    wb.created = new Date();

    const styleTitle = (row: ExcelJS.Row) => {
      row.font = { bold: true, size: 11, color: { argb: 'FF1E293B' } };
      row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE2E8F0' } };
    };
    const styleHeader = (row: ExcelJS.Row) => {
      row.font = { bold: true, size: 10, color: { argb: 'FF334155' } };
      row.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F5F9' } };
    };

    // 1. Overview Sheet
    const wsOverview = wb.addWorksheet('Overview');
    wsOverview.getColumn(1).width = 36;
    wsOverview.getColumn(2).width = 24;

    styleTitle(wsOverview.addRow(['Sales Report Overview', '']));
    wsOverview.addRow(['Period', `${report.period.from ? formatYmdToDDMMYYYY(report.period.from) : 'Start'} to ${report.period.to ? formatYmdToDDMMYYYY(report.period.to) : 'Today'}`]);
    wsOverview.addRow(['Sales User Filter', query.lead_by && query.lead_by !== 'all' ? query.lead_by : 'All Users']);
    wsOverview.addRow(['Campaign Filter', query.campaign_id && query.campaign_id !== 'all' ? query.campaign_id : 'All Campaigns']);
    wsOverview.addRow([]);

    styleTitle(wsOverview.addRow(['Calling Performance', 'Count']));
    wsOverview.addRow(['Total Calls Made (Received + Not Received)', report.calls.total]);
    wsOverview.addRow(['Calls Received', report.calls.received]);
    wsOverview.addRow(['Calls Not Received', report.calls.not_received]);
    wsOverview.addRow(['Calls Without Status (Not Counted)', report.calls.without_status]);
    wsOverview.addRow([]);

    styleHeader(wsOverview.addRow(['Received Call Outcome', 'Calls']));
    report.received_outcomes.forEach((o) => wsOverview.addRow([o.outcome, o.count]));
    const totalCallsRow = wsOverview.addRow(['Total Received Calls', report.calls.received]);
    totalCallsRow.font = { bold: true };
    wsOverview.addRow([]);

    styleTitle(wsOverview.addRow(['Pipeline & Database Totals', 'Value']));
    wsOverview.addRow(['Total Companies in Database', report.totals.companies]);
    wsOverview.addRow(['Companies Added in Period', report.totals.companies_in_period]);
    wsOverview.addRow(['Total Leads', report.totals.leads]);
    wsOverview.addRow(['Open Leads', report.totals.open]);
    wsOverview.addRow(['Converted (Won)', report.totals.converted]);
    wsOverview.addRow(['Lost Leads', report.totals.lost]);
    wsOverview.addRow(['On Hold Leads', report.totals.on_hold]);
    wsOverview.addRow(['Conversion Rate', `${report.totals.conversion_rate}%`]);
    wsOverview.addRow(['Average Days to Convert', report.totals.avg_days_to_convert === null ? '—' : `${report.totals.avg_days_to_convert} days`]);
    wsOverview.addRow(['Overdue Follow-ups (Current)', report.totals.overdue_follow_ups]);
    wsOverview.addRow(['Leads with No Recent Contact (7+ Days)', report.totals.leads_no_recent_contact]);

    // 2. Pipeline & Trend Sheet
    const wsPipeline = wb.addWorksheet('Pipeline & Trend');
    wsPipeline.getColumn(1).width = 24;
    wsPipeline.getColumn(2).width = 16;
    wsPipeline.getColumn(3).width = 16;

    styleTitle(wsPipeline.addRow(['Pipeline by Status', '', '']));
    styleHeader(wsPipeline.addRow(['Stage', 'Leads', 'Share']));
    report.by_stage.forEach((s) => {
      const share = report.totals.leads ? `${Math.round((s.count / report.totals.leads) * 100)}%` : '0%';
      wsPipeline.addRow([s.stage, s.count, share]);
    });
    wsPipeline.addRow([]);

    styleTitle(wsPipeline.addRow(['Monthly Trend (Last 6 Months)', '', '']));
    styleHeader(wsPipeline.addRow(['Month', 'Leads Added', 'Won']));
    report.trend.forEach((m) => wsPipeline.addRow([m.label, m.created, m.converted]));

    // 3. Sources & Services Sheet
    const wsSources = wb.addWorksheet('Sources & Services');
    wsSources.getColumn(1).width = 32;
    wsSources.getColumn(2).width = 12;
    wsSources.getColumn(3).width = 12;
    wsSources.getColumn(4).width = 12;
    wsSources.getColumn(5).width = 16;

    styleTitle(wsSources.addRow(['Lead Sources', '', '', '', '']));
    styleHeader(wsSources.addRow(['Source', 'Leads', 'Won', 'Lost', 'Conversion Rate']));
    report.by_source.forEach((r) => wsSources.addRow([r.name, r.total, r.converted, r.lost, `${r.conversion_rate}%`]));
    wsSources.addRow([]);

    styleTitle(wsSources.addRow(['Service Fit', '', '', '', '']));
    styleHeader(wsSources.addRow(['Service', 'Leads', 'Won', 'Lost', 'Conversion Rate']));
    report.by_service_fit.forEach((r) => wsSources.addRow([r.name, r.total, r.converted, r.lost, `${r.conversion_rate}%`]));

    // 4. Team & Lost Reasons Sheet
    const wsTeam = wb.addWorksheet('Team & Lost Reasons');
    wsTeam.getColumn(1).width = 30;
    wsTeam.getColumn(2).width = 12;
    wsTeam.getColumn(3).width = 12;
    wsTeam.getColumn(4).width = 12;
    wsTeam.getColumn(5).width = 12;
    wsTeam.getColumn(6).width = 16;

    styleTitle(wsTeam.addRow(['Performance by Person', '', '', '', '', '']));
    styleHeader(wsTeam.addRow(['Person', 'Leads', 'Open', 'Won', 'Lost', 'Conversion Rate']));
    report.by_user.forEach((r) => wsTeam.addRow([r.name, r.total, r.open, r.converted, r.lost, `${r.conversion_rate}%`]));
    wsTeam.addRow([]);

    styleTitle(wsTeam.addRow(['Lost Reasons', '', '']));
    styleHeader(wsTeam.addRow(['Reason', 'Leads', 'Share']));
    if (report.lost_reasons.length === 0) {
      wsTeam.addRow(['No lost leads in this period', 0, '0%']);
    } else {
      report.lost_reasons.forEach((r) => wsTeam.addRow([r.reason, r.count, `${r.percent}%`]));
    }

    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    return {
      buffer,
      filename: `sales-report-${report.period.from ? formatYmdToFilenameDate(report.period.from) : 'all'}-${report.period.to ? formatYmdToFilenameDate(report.period.to) : 'today'}.xlsx`,
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    };
  }

  async summary(query: SalesReportQuery, actor: SalesActor): Promise<SalesReportResult> {
    const { period, personId, campaignId } = this.filters(query, actor);
    // A campaign has no leads of its own: it reaches them through the companies added to it.
    const companyIds = campaignId ? await this.repo.campaignCompanyIds(campaignId) : undefined;
    const scope = { personId, companyIds };
    const [rows, extras, calls, outcomeRows] = await Promise.all([
      this.repo.leadRows(scope),
      this.repo.extras(period, scope),
      this.repo.callCounts(period, { personId, campaignId }),
      this.repo.receivedOutcomeCounts(period, { personId, campaignId }),
    ]);

    // Every outcome on the list is shown, with zero when nothing matches.
    const received_outcomes = OUTCOMES.map((outcome) => ({
      outcome: outcome as string,
      count: outcomeRows.find((r) => r.outcome === outcome)?.count ?? 0,
    }));
    const listed = received_outcomes.reduce((sum, r) => sum + r.count, 0);
    // Keeps the breakdown adding up to the Calls Received card.
    const unlisted = outcomeRows.reduce((sum, r) => sum + r.count, 0) - listed;
    if (unlisted > 0) received_outcomes.push({ outcome: OUTCOME_NOT_RECORDED, count: unlisted });

    return { ...buildSalesReport(rows, period, extras), calls, received_outcomes };
  }

  /** The records behind one number of the outcome breakdown. */
  async receivedCalls(query: SalesReportQuery, outcome: string, actor: SalesActor): Promise<{ items: SalesReportCallRecord[] }> {
    const { period, personId, campaignId } = this.filters(query, actor);
    const items = await this.repo.receivedCalls(period, { personId, campaignId }, outcome === OUTCOME_NOT_RECORDED ? null : outcome);
    return { items };
  }

  /** The calls a card counts: not received, or saved without a status. */
  async calls(query: SalesReportQuery, status: SalesReportCallStatus, actor: SalesActor): Promise<{ items: CompanyCallAttempt[] }> {
    const { period, personId, campaignId } = this.filters(query, actor);
    return { items: await this.repo.callsByStatus(period, { personId, campaignId }, status) };
  }

  private filters(query: SalesReportQuery, actor: SalesActor) {
    if (query.from && query.to && query.from > query.to) {
      throw new FieldValidationError([{ field: 'from', message: 'The start date must not be after the end date.' }]);
    }

    let personId: number | undefined;
    if (!actor.is_admin || query.lead_by === 'me') personId = actor.emp_id;
    else if (query.lead_by && query.lead_by !== 'all') personId = Number(query.lead_by);

    return {
      period: {
        from: query.from ? istDayBoundary(query.from, 'start') : null,
        to: query.to ? istDayBoundary(query.to, 'end') : null,
      },
      personId,
      campaignId: query.campaign_id && query.campaign_id !== 'all' ? Number(query.campaign_id) : undefined,
    };
  }
}
