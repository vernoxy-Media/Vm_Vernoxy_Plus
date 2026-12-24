import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ProcessTaskRecurrencesUseCase } from '../../application/use-cases/task-recurrence.use-cases';

const EVERY_MS = 15 * 60_000;

/**
 * Creates recurring task occurrences every 15 minutes.
 * Off when NODE_ENV=test or TASK_RECURRING_JOBS_ENABLED=false.
 */
@Injectable()
export class TaskRecurrenceJob implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(TaskRecurrenceJob.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly processor: ProcessTaskRecurrencesUseCase) {}

  onApplicationBootstrap() {
    if (process.env.TASK_RECURRING_JOBS_ENABLED === 'false' || process.env.NODE_ENV === 'test') {
      return;
    }
    setTimeout(() => void this.tick(), 30_000);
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
      if (res.createdTaskIds.length > 0) {
        this.logger.log(
          `Created ${res.createdTaskIds.length} recurring issue(s): ${res.createdTaskIds.join(', ')}`,
        );
      }
      if (res.errors.length > 0) {
        this.logger.warn(
          `Recurring job had ${res.errors.length} rule error(s): ${res.errors.map((e) => `#${e.recurrenceId}: ${e.error}`).join('; ')}`,
        );
      }
    } catch (err: any) {
      this.logger.warn(`Task recurrence job failed: ${err?.message}`);
    } finally {
      this.running = false;
    }
  }
}
