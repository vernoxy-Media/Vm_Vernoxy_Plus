import { Injectable, Logger } from '@nestjs/common';
import {
  AutomationDispatchPort,
  AutomationEventQueuePort,
  EnqueueAutomationEventInput,
} from '../../domain/ports/automation-event.port';

/**
 * Writes automation events into `automation_event_queue` inside the caller's DB transaction.
 */
@Injectable()
export class PrismaAutomationEventRepository implements AutomationEventQueuePort {
  async enqueueTx(tx: any, input: EnqueueAutomationEventInput): Promise<number> {
    const row = await tx.automation_event_queue.create({
      data: {
        project_id: input.projectId,
        task_id: input.taskId,
        trigger_type: input.triggerType,
        initiator_emp_id: input.initiatorEmpId,
        payload: input.payload ?? {},
        source_rule_id: input.sourceRuleId ?? null,
        chain_depth: input.chainDepth ?? 0,
        status: 'pending',
      },
      select: { event_id: true },
    });
    return Number(row.event_id);
  }
}

/**
 * Post-commit dispatcher bridge. AutomationModule registers its processor on bootstrap
 * so TasksModule never imports AutomationModule (no circular dependency).
 */
@Injectable()
export class AutomationDispatchBridge implements AutomationDispatchPort {
  private readonly logger = new Logger(AutomationDispatchBridge.name);
  private handler: ((eventIds: number[]) => Promise<void>) | null = null;

  register(handler: (eventIds: number[]) => Promise<void>): void {
    this.handler = handler;
  }

  dispatch(eventIds: number[]): void {
    if (!this.handler || eventIds.length === 0) return;
    const fn = this.handler;
    setImmediate(() => {
      void fn(eventIds).catch((err) => {
        this.logger.warn(`Inline automation dispatch failed: ${err?.message ?? err}`);
      });
    });
  }
}
