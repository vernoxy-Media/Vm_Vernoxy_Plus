import { customFetch } from '@vernoxy-pulse/api-client';
import type {
  CfdReportResult,
  ControlChartReportResult,
  CreatedVsResolvedReportResult,
} from '../utils/extra-reports';

async function unwrap<T>(res: { data?: T } | T): Promise<T> {
  if (res && typeof res === 'object' && 'data' in res) return (res as { data: T }).data;
  return res as T;
}

export interface ExtraReportQueryParams {
  from?: string;
  to?: string;
  sprintId?: number | null;
  epicId?: number | null;
}

function toQs(params: ExtraReportQueryParams): string {
  const sp = new URLSearchParams();
  if (params.from) sp.set('from', params.from);
  if (params.to) sp.set('to', params.to);
  if (params.sprintId) sp.set('sprintId', String(params.sprintId));
  if (params.epicId) sp.set('epicId', String(params.epicId));
  const str = sp.toString();
  return str ? `?${str}` : '';
}

export async function fetchCfdReport(
  projectId: number,
  params: ExtraReportQueryParams,
): Promise<CfdReportResult> {
  const res = await customFetch<CfdReportResult>(
    `/api/v1/projects/${projectId}/reports/cfd${toQs(params)}`,
  );
  return unwrap<CfdReportResult>(res);
}

export async function fetchCreatedVsResolvedReport(
  projectId: number,
  params: ExtraReportQueryParams,
): Promise<CreatedVsResolvedReportResult> {
  const res = await customFetch<CreatedVsResolvedReportResult>(
    `/api/v1/projects/${projectId}/reports/created-vs-resolved${toQs(params)}`,
  );
  return unwrap<CreatedVsResolvedReportResult>(res);
}

export async function fetchControlChartReport(
  projectId: number,
  params: ExtraReportQueryParams,
): Promise<ControlChartReportResult> {
  const res = await customFetch<ControlChartReportResult>(
    `/api/v1/projects/${projectId}/reports/control${toQs(params)}`,
  );
  return unwrap<ControlChartReportResult>(res);
}
