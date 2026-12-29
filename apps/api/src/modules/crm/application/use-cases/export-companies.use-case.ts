import * as crypto from 'crypto';
import {
  DataTransferJob,
  ExportSource,
  TransferJobRepository,
  IST_OFFSET_MS,
  formatFilenameDate,
} from '../../../data-transfer/public-api';
import { CompanyExportFilters } from '../../domain/entities/company-export-filters';

export interface ExportCompaniesInput {
  format: 'xlsx' | 'csv';
  filters: CompanyExportFilters;
  adminEmpId: number;
  outputStream: NodeJS.WritableStream;
  onClientDisconnect?: (callback: () => Promise<void>) => void;
}

export class ExportCompaniesUseCase {
  constructor(
    private readonly jobRepository: TransferJobRepository,
    private readonly exportSource: ExportSource,
  ) {}

  async execute(input: ExportCompaniesInput): Promise<{ jobId: string; filename: string }> {
    const { format, filters, adminEmpId, outputStream } = input;

    // 1. Check cap (bounded count query)
    await this.exportSource.countMatching(filters);

    // 2. Create audited export job row with status 'running'
    const now = new Date();
    const jobId = crypto.randomUUID();

    const job = new DataTransferJob({
      jobId,
      direction: 'export',
      entityType: 'companies',
      format,
      status: 'running',
      options: { filters },
      startedAt: now,
      createdBy: adminEmpId,
    });

    await this.jobRepository.create(job);

    // Safe timestamp filename: companies-DD-MM-YYYY-HHmm.<ext> (IST)
    const istNow = new Date(now.getTime() + IST_OFFSET_MS);
    const pad = (n: number) => String(n).padStart(2, '0');
    const HH = pad(istNow.getUTCHours());
    const mm = pad(istNow.getUTCMinutes());
    const filename = `companies-${formatFilenameDate(now)}-${HH}${mm}.${format}`;

    let isCompleted = false;

    if (input.onClientDisconnect) {
      input.onClientDisconnect(async () => {
        if (!isCompleted) {
          await this.jobRepository.updateStatus(jobId, 'failed', {
            errorMessage: 'Client disconnected',
            finishedAt: new Date(),
          });
        }
      });
    }

    try {
      const { totalRows } = await this.exportSource.streamExport(
        job,
        format,
        filters,
        outputStream,
      );

      isCompleted = true;
      const finishedAt = new Date();
      await this.jobRepository.updateStatus(jobId, 'completed', {
        finishedAt,
      });
      await this.jobRepository.updateProgress(jobId, {
        totalRows,
        processedRows: totalRows,
      });

      return { jobId, filename };
    } catch (err: any) {
      if (!isCompleted) {
        await this.jobRepository.updateStatus(jobId, 'failed', {
          errorMessage: err.message || 'Export failed',
          finishedAt: new Date(),
        });
      }
      throw err;
    }
  }
}
