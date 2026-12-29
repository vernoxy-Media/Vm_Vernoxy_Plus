import { Inject, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ExecuteAutomationUseCase } from '../../application/use-cases/execute-automation.use-case';
import { AutomationRepositoryPort } from '../../domain/ports/automation.repository.port';
import { AUTOMATION_TOKENS } from '../../domain/ports/tokens';

const EVERY_MS = 30_000;
const PRUNE_INTERVAL_MS = 24 * 60 * 60_000;

/**
 * Retries pending/stuck automation queue events and prunes old audit/queue rows daily.
 * Off by default unless AUTOMATION_JOBS_ENABLED === 'true' && NODE_ENV !== 'test'.
 */
@Injectable()
export class AutomationQueueJob implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(AutomationQueueJob.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private lastPruneAt = 0;

  constructor(
    private readonly executor: ExecuteAutomationUseCase,
    @Inject(AUTOMATION_TOKENS.AutomationRepositoryPort)
    private readonly repo: AutomationRepositoryPort,
  ) {}

  onApplicationBootstrap() {
    if (process.env.AUTOMATION_JOBS_ENABLED !== 'true' || process.env.NODE_ENV === 'test') {
      return;
    }
    setTimeout(() => void this.tick(), 15_000);
    this.timer = setInterval(() => void this.tick(), EVERY_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      await this.executor.processPendingQueueBatch(20);
      const now = Date.now();
      if (now - this.lastPruneAt >= PRUNE_INTERVAL_MS) {
        this.lastPruneAt = now;
        const execBefore = new Date(now - 90 * 86_400_000);
        const queueBefore = new Date(now - 7 * 86_400_000);
        const pruned = await this.repo.pruneOldRecords(execBefore, queueBefore);
        if (pruned.executionsDeleted > 0 || pruned.queueDeleted > 0) {
          this.logger.log(
            `Pruned ${pruned.executionsDeleted} automation executions and ${pruned.queueDeleted} queue rows`,
          );
        }
      }
    } catch (err: any) {
      this.logger.warn(`AutomationQueueJob failed: ${err?.message ?? err}`);
    } finally {
      this.running = false;
    }
  }
}
