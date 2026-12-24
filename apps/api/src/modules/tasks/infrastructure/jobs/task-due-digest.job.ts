import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { TaskEmailOutboxService } from '../../application/services/task-email-outbox.service';
import { addDaysToIso, toIstDateString } from '../../domain/services/recurrence-schedule';

const EVERY_MS = 60 * 60_000;

/**
 * Enqueues one daily email per person listing issues due tomorrow or overdue.
 * Runs at >= 09:00 IST, gated by TASK_EMAIL_JOBS_ENABLED === 'true' and NODE_ENV !== 'test'.
 */
@Injectable()
export class TaskDueDigestJob implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(TaskDueDigestJob.name);
  private timer: NodeJS.Timeout | null = null;
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: TaskEmailOutboxService,
  ) {}

  onApplicationBootstrap() {
    if (process.env.TASK_EMAIL_JOBS_ENABLED !== 'true' || process.env.NODE_ENV === 'test') {
      return;
    }
    setTimeout(() => void this.tick(), 40_000);
    this.timer = setInterval(() => void this.tick(), EVERY_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(now: Date = new Date()): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      const istTime = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        hour12: false,
      }).format(now);
      if (Number(istTime) < 9) return;

      const todayIso = toIstDateString(now);
      const tomorrowIso = addDaysToIso(todayIso, 1);

      const dueTasks = await this.prisma.tasks.findMany({
        where: {
          deleted_at: null,
          stage: { not: 'completed' },
          due_date: { lte: new Date(`${tomorrowIso}T00:00:00.000Z`) },
          task_assignees: { some: { deleted_at: null } },
        },
        select: {
          task_id: true,
          task_code: true,
          title: true,
          due_date: true,
          task_assignees: {
            where: { deleted_at: null },
            select: { employee_id: true },
          },
        },
      });

      const byEmp = new Map<number, Array<{ code: string; title: string; due: string }>>();
      for (const t of dueTasks) {
        const due = t.due_date ? t.due_date.toISOString().slice(0, 10) : tomorrowIso;
        for (const a of t.task_assignees) {
          const list = byEmp.get(a.employee_id) ?? [];
          list.push({ code: t.task_code, title: t.title, due });
          byEmp.set(a.employee_id, list);
        }
      }

      for (const [empId, list] of byEmp.entries()) {
        const lines = list
          .slice(0, 15)
          .map((i) =>
            i.due < todayIso
              ? `${i.code} "${i.title}" (overdue: ${i.due})`
              : `${i.code} "${i.title}" (due tomorrow: ${i.due})`,
          );
        await this.outbox.enqueue({
          recipientIds: [empId],
          eventKey: 'issue_due_digest',
          summaryLine: lines.join('\n'),
          dedupeKey: `due_digest:${todayIso}`,
          sendAfterOverride: now,
          now,
        });
      }
    } catch (err: any) {
      this.logger.warn(`Due digest job failed: ${err?.message}`);
    } finally {
      this.running = false;
    }
  }
}
