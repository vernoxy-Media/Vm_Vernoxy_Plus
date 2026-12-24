import { PrismaService } from '../../../../core/prisma/prisma.service';
import type { TaskMailPort } from '../../domain/ports/task-mail.port';
import {
  applyEmailRedirect,
  computeNextRetryAt,
  renderDigestEmail,
  renderGroupedIssueEmail,
} from '../../domain/services/task-email-renderer';

export interface ClaimedOutboxRow {
  outbox_id: bigint;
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
  attempts: number;
}

export class ProcessEmailOutboxUseCase {
  constructor(
    private readonly prisma: PrismaService,
    private readonly mail: TaskMailPort,
  ) {}

  async execute(now: Date = new Date()): Promise<{
    claimed: number;
    sentGroups: number;
    failedGroups: number;
  }> {
    // Reclaim rows stuck in 'processing' for > 10 minutes
    await this.prisma.$executeRaw`
      UPDATE email_outbox
      SET status = 'pending', claimed_at = NULL
      WHERE status = 'processing'
        AND claimed_at < ${new Date(now.getTime() - 10 * 60_000)}
    `;

    // Atomically claim due pending rows so concurrent API processes never double-send
    const claimed = await this.prisma.$queryRaw<ClaimedOutboxRow[]>`
      UPDATE email_outbox
      SET status = 'processing', claimed_at = clock_timestamp()
      WHERE outbox_id IN (
        SELECT outbox_id
        FROM email_outbox
        WHERE status = 'pending'
          AND send_after <= ${now}
          AND next_attempt_at <= ${now}
        ORDER BY send_after ASC, outbox_id ASC
        FOR UPDATE SKIP LOCKED
        LIMIT 50
      )
      RETURNING outbox_id, recipient_id, recipient_email, event_key, task_id, task_code,
                task_title, actor_id, actor_name, summary_line, comment_body, attempts
    `;

    if (claimed.length === 0) {
      return { claimed: 0, sentGroups: 0, failedGroups: 0 };
    }

    // Group by (recipient_id, task_id) for issue emails, or (recipient_id, 'digest') for due/daily digests
    const groups = new Map<string, ClaimedOutboxRow[]>();
    for (const row of claimed) {
      const key =
        row.event_key === 'issue_due_digest' || !row.task_id || !row.task_code
          ? `${row.recipient_id}:digest`
          : `${row.recipient_id}:task:${row.task_id}`;
      const list = groups.get(key) ?? [];
      list.push(row);
      groups.set(key, list);
    }

    const appUrl =
      process.env.APP_URL || process.env.WEB_ORIGIN || 'http://localhost:5173';
    const redirectTo = process.env.EMAIL_REDIRECT_TO;

    let sentGroups = 0;
    let failedGroups = 0;

    for (const rows of groups.values()) {
      const first = rows[0]!;
      const isDigest =
        first.event_key === 'issue_due_digest' || !first.task_id || !first.task_code;

      const rendered = isDigest
        ? renderDigestEmail({ items: rows }, appUrl)
        : renderGroupedIssueEmail(
            {
              taskCode: first.task_code!,
              taskTitle: first.task_title || first.task_code!,
              items: rows,
            },
            appUrl,
          );

      const finalMsg = applyEmailRedirect(
        first.recipient_email,
        rendered.subject,
        rendered.text,
        rendered.html,
        redirectTo,
      );

      const ids = rows.map((r) => r.outbox_id);
      try {
        await this.mail.send(finalMsg);
        await this.prisma.$executeRaw`
          UPDATE email_outbox
          SET status = 'sent', sent_at = clock_timestamp(), claimed_at = NULL, last_error = NULL
          WHERE outbox_id = ANY(${ids}::bigint[])
        `;
        sentGroups++;
      } catch (err: any) {
        const msg = err?.message ? String(err.message).slice(0, 1000) : 'Send failed';
        failedGroups++;
        for (const row of rows) {
          const nextAttempts = (row.attempts ?? 0) + 1;
          const isFinal = nextAttempts >= 3;
          const nextRetry = computeNextRetryAt(nextAttempts, now);
          await this.prisma.email_outbox.update({
            where: { outbox_id: row.outbox_id },
            data: {
              status: isFinal ? 'failed' : 'pending',
              attempts: nextAttempts,
              next_attempt_at: nextRetry,
              claimed_at: null,
              last_error: msg,
            },
          });
        }
      }
    }

    return { claimed: claimed.length, sentGroups, failedGroups };
  }
}
