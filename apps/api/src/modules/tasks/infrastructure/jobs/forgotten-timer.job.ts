import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { TaskTimerUseCase } from '../../application/use-cases/task-timer.use-case';

/** How often running timers are checked. */
const EVERY_MS = 10 * 60_000;

/**
 * Stops forgotten task timers (punched out, a full working day, or past midnight) and asks the owner
 * to review the logged time. Off in tests and when TASK_TIMER_JOBS_ENABLED=false.
 */
@Injectable()
export class ForgottenTimerJob implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ForgottenTimerJob.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly timers: TaskTimerUseCase) {}

  onApplicationBootstrap() {
    if (process.env.TASK_TIMER_JOBS_ENABLED === 'false' || process.env.NODE_ENV === 'test') return;
    setTimeout(() => this.tick(), 30_000);
    this.timer = setInterval(() => this.tick(), EVERY_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const stopped = await this.timers.stopForgottenTimers();
      if (stopped.length) this.logger.log(`Stopped ${stopped.length} forgotten timer(s): ${stopped.map((s) => s.task_code).join(', ')}`);
    } catch (err: any) {
      this.logger.warn(`Forgotten timer job failed: ${err?.message}`);
    } finally {
      this.running = false;
    }
  }
}
