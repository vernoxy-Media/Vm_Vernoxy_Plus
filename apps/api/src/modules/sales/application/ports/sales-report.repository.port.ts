import { ReportExtras, ReportLeadRow } from '../../domain/services/sales-report.service';
import { CompanyCallAttempt, CompanyCallRow } from '../../domain/services/company-call-report.service';

export interface SalesReportScope {
  /** Only this person's leads and follow-ups. */
  personId?: number;
  /** Only these companies. An empty list means nothing matches; leave out for no company restriction. */
  companyIds?: number[];
}

export interface SalesReportCallCounts {
  /** Always received + not_received. */
  total: number;
  received: number;
  not_received: number;
  /** Saved calls with neither status. They are not part of the total. */
  without_status: number;
}

export interface SalesReportCallScope {
  /** Only calls this person logged. */
  personId?: number;
  /** Only calls logged inside this campaign. */
  campaignId?: number;
}

export interface SalesReportCallRecord {
  communication_id: number;
  company_id: number | null;
  company_name: string | null;
  contact_person: string | null;
  call_date: Date;
  what_discussed: string;
  called_by: string | null;
}

export interface CompanyCallExcelPort {
  build(rows: CompanyCallRow[]): Promise<Buffer>;
}

/** The calls behind a card of the report. */
export type SalesReportCallStatus = 'not_received' | 'without_status';

export interface SalesReportRepositoryPort {
  /** The calls of the selection with this status, newest first; as many as callCounts counts. */
  callsByStatus(range: { from: Date | null; to: Date | null }, scope: SalesReportCallScope, status: SalesReportCallStatus): Promise<CompanyCallAttempt[]>;
  /** Every call attempt of the selection, whatever its status. */
  callAttempts(range: { from: Date | null; to: Date | null }, scope: SalesReportCallScope): Promise<CompanyCallAttempt[]>;
  /** One company's calls within the selection, newest first. */
  companyCallHistory(companyId: number, range: { from: Date | null; to: Date | null }, scope: SalesReportCallScope): Promise<CompanyCallAttempt[]>;
  /** Call attempts made in the period, optionally by one person and optionally only those logged inside one campaign. */
  callCounts(range: { from: Date | null; to: Date | null }, scope: SalesReportCallScope): Promise<SalesReportCallCounts>;
  /** The received calls of the same selection, counted by their saved outcome. */
  receivedOutcomeCounts(range: { from: Date | null; to: Date | null }, scope: SalesReportCallScope): Promise<Array<{ outcome: string | null; count: number }>>;
  /** The received calls with one outcome, ordered by company. A null outcome means none from the list was saved. */
  receivedCalls(range: { from: Date | null; to: Date | null }, scope: SalesReportCallScope, outcome: string | null): Promise<SalesReportCallRecord[]>;
  /** The companies in a live campaign; empty when the campaign does not exist. */
  campaignCompanyIds(campaignId: number): Promise<number[]>;
  /** Every live lead in the scope, with the few fields the report needs. */
  leadRows(scope: SalesReportScope): Promise<ReportLeadRow[]>;
  /** Company counts (narrowed by companies only) and the number of Overdue follow-ups (narrowed by both). */
  extras(range: { from: Date | null; to: Date | null }, scope: SalesReportScope): Promise<ReportExtras>;
}

export const SALES_REPORT_REPOSITORY_PORT_TOKEN = Symbol('SalesReportRepositoryPort');
