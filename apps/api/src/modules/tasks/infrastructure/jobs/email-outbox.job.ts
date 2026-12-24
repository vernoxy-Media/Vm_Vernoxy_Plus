import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ProcessEmailOutboxUseCase } from '../../application/use-cases/process-email-outbox.use-case';

const EVERY_MS = 60_000;

/**
 * Delivers queued task notification emails from email_outbox every 60s.
 * Defaults to OFF: only runs when TASK_EMAIL_JOBS_ENABLED === 'true' and NODE_ENV !== 'test'.
 */
@Injectable()
export class EmailOutboxJob implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(EmailOutboxJob.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly processor: ProcessEmailOutboxUseCase) {}

  onApplicationBootstrap() {
    if (process.env.TASK_EMAIL_JOBS_ENABLED !== 'true' || process.env.NODE_ENV === 'test') {
      return;
    }
    setTimeout(() => void this.tick(), 25_000);
    this.timer = setInterval(() => void this.tick(), EVERY_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const res = await this.processor.execute(new Date());
      if (res.sentGroups > 0 || res.failedGroups > 0) {
        this.logger.log(
          `Email outbox: sent=${res.sentGroups}, failed=${res.failedGroups} (claimed=${res.claimed})`,
        );
      }
    } catch (err: any) {
      this.logger.warn(`Email outbox job failed: ${err?.message}`);
    } finally {
      this.running = false;
    }
  }
}
