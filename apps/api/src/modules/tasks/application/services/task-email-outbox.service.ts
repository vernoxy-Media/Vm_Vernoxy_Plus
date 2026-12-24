import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import {
  defaultPreferenceEnabled,
  type EmailDigestMode,
  type IssueNotificationEventKey,
} from '../../../notifications/public-api';
import { computeSendAfter } from '../../domain/services/task-email-renderer';

export interface EnqueueTaskEmailInput {
  recipientIds: number[];
  actorId?: number | null;
  eventKey: IssueNotificationEventKey;
  taskId?: number | null;
  taskCode?: string | null;
  taskTitle?: string | null;
  actorName?: string | null;
  summaryLine: string;
  commentBody?: string | null;
  dedupeKey?: string | null;
  sendAfterOverride?: Date;
  tx?: any;
  now?: Date;
}

@Injectable()
export class TaskEmailOutboxService {
  constructor(private readonly prisma: PrismaService) {}

  async enqueue(input: EnqueueTaskEmailInput): Promise<number> {
    const uniqueIds = Array.from(
      new Set(
        input.recipientIds.filter(
          (id) => Number.isInteger(id) && id > 0 && id !== input.actorId,
        ),
      ),
    );
    if (uniqueIds.length === 0) return 0;

    const db = input.tx ?? this.prisma;
    const now = input.now ?? new Date();

    const [employees, prefs] = await Promise.all([
      db.employees.findMany({
        where: {
          emp_id: { in: uniqueIds },
          status: 'Active',
          deleted_at: null,
        },
        select: {
          emp_id: true,
          email: true,
          office_email: true,
          email_digest_mode: true,
        },
      }),
      db.notification_preferences.findMany({
        where: {
          employee_id: { in: uniqueIds },
          event_key: input.eventKey,
          channel: 'email',
        },
        select: { employee_id: true, enabled: true },
      }),
    ]);

    const prefMap = new Map<number, boolean>(
      prefs.map((p: any) => [p.employee_id, Boolean(p.enabled)]),
    );
    const defaultEnabled = defaultPreferenceEnabled(input.eventKey, 'email');

    const rowsToInsert: Array<{
      recipient_id: number;
      recipient_email: string;
      event_key: string;
      task_id: number | null;
      task_code: string | null;
      task_title: string | null;
      actor_id: number | null;
      actor_name: string | null;
      summary_line: string;
      comment_body: string | null;
      dedupe_key: string | null;
      send_after: Date;
    }> = [];

    for (const emp of employees) {
      const email = (emp.office_email || emp.email || '').trim();
      if (!email) continue;
      const digestMode = (emp.email_digest_mode as EmailDigestMode) || 'instant';
      if (digestMode === 'never') continue;

      const enabled = prefMap.has(emp.emp_id) ? prefMap.get(emp.emp_id)! : defaultEnabled;
      if (!enabled) continue;

      const sendAfter =
        input.sendAfterOverride ??
        computeSendAfter(
          input.eventKey === 'issue_due_digest' ? 'daily_digest' : digestMode,
          now,
        );

      rowsToInsert.push({
        recipient_id: emp.emp_id,
        recipient_email: email,
        event_key: input.eventKey,
        task_id: input.taskId ?? null,
        task_code: input.taskCode ?? null,
        task_title: input.taskTitle ? input.taskTitle.slice(0, 300) : null,
        actor_id: input.actorId ?? null,
        actor_name: input.actorName ? input.actorName.slice(0, 150) : null,
        summary_line: input.summaryLine,
        comment_body: input.commentBody ?? null,
        dedupe_key: input.dedupeKey ?? null,
        send_after: sendAfter,
      });
    }

    if (rowsToInsert.length === 0) return 0;

    const res = await db.email_outbox.createMany({
      data: rowsToInsert,
      skipDuplicates: true,
    });
    return res.count;
  }
}
