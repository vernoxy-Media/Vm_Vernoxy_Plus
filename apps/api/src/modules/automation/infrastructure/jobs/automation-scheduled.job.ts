import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ExecuteAutomationUseCase } from '../../application/use-cases/execute-automation.use-case';

const EVERY_MS = 60_000;

/**
 * Runs due scheduled project automation rules (IST).
 * Off by default unless AUTOMATION_JOBS_ENABLED === 'true' && NODE_ENV !== 'test'.
 */
@Injectable()
export class AutomationScheduledJob implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AutomationScheduledJob.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(private readonly executor: ExecuteAutomationUseCase) {}

  onApplicationBootstrap() {
    if (process.env.AUTOMATION_JOBS_ENABLED !== 'true' || process.env.NODE_ENV === 'test') {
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
      const count = await this.executor.runDueScheduledRules(new Date());
      if (count > 0) {
        this.logger.log(`Processed ${count} due scheduled automation rule(s)`);
      }
    } catch (err: any) {
      this.logger.warn(`AutomationScheduledJob failed: ${err?.message ?? err}`);
    } finally {
      this.running = false;
    }
  }
}
