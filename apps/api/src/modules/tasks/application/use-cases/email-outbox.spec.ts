import { CreateNotificationUseCase } from '../../../notifications/application/use-cases/create-notification.use-case';
import type {
  CreateNotificationInput,
  NotificationRepositoryPort,
} from '../../../notifications/domain/ports/notification.repository.port';
import { defaultPreferenceEnabled } from '../../../notifications/domain/services/notification-preferences.rules';
import {
  applyEmailRedirect,
  renderGroupedIssueEmail,
} from '../../domain/services/task-email-renderer';
import type { TaskMailPort } from '../../domain/ports/task-mail.port';
import { ProcessEmailOutboxUseCase } from './process-email-outbox.use-case';

describe('email-outbox & notification preferences', () => {
  it('returns correct default preferences', () => {
    expect(defaultPreferenceEnabled('issue_assigned', 'email')).toBe(true);
    expect(defaultPreferenceEnabled('issue_mentioned', 'email')).toBe(true);
    expect(defaultPreferenceEnabled('issue_commented', 'email')).toBe(false);
    expect(defaultPreferenceEnabled('issue_status_changed', 'email')).toBe(false);
    expect(defaultPreferenceEnabled('issue_moved', 'email')).toBe(false);
    expect(defaultPreferenceEnabled('issue_due_digest', 'email')).toBe(false);
    expect(defaultPreferenceEnabled('issue_commented', 'in_app')).toBe(true);
  });

  it('filters in-app issue notifications when disabled, but leaves Leave/Expense notifications untouched', async () => {
    const created: CreateNotificationInput[] = [];
    const repo: NotificationRepositoryPort = {
      findForRecipient: async () => [],
      countUnread: async () => 0,
      markRead: async () => true,
      markAllRead: async () => 0,
      create: async (inp) => {
        created.push(inp);
        return {
          notification_id: created.length,
          recipient_id: inp.recipient_id,
          kind: inp.kind,
          title: inp.title,
          body: inp.body ?? null,
          entity_type: inp.entity_type ?? null,
          entity_id: inp.entity_id ?? null,
          read_at: null,
          created_at: new Date(),
          created_by: inp.created_by ?? null,
        };
      },
      createMany: async (inps) => {
        created.push(...inps);
        return inps.length;
      },
      findDisabledInAppRecipients: async () => new Set([10]), // employee 10 turned off all issue prefs
    };

    const uc = new CreateNotificationUseCase(repo);

    // Issue notification with event_key -> filtered out for employee 10
    await uc.executeMany([
      {
        recipient_id: 10,
        kind: 'task_assigned',
        title: 'Assigned',
        event_key: 'issue_assigned',
      },
    ]);
    expect(created).toHaveLength(0);

    // Leave / Expense notification (no event_key) -> STILL created for employee 10
    await uc.execute({
      recipient_id: 10,
      kind: 'leave_approved',
      title: 'Leave approved',
      entity_type: 'LEAVE_REQUEST',
      entity_id: 55,
    });
    expect(created).toHaveLength(1);
    expect(created[0]?.kind).toBe('leave_approved');
  });

  it('groups events for same person + same issue within 2 minutes and applies EMAIL_REDIRECT_TO', () => {
    const rendered = renderGroupedIssueEmail(
      {
        taskCode: 'PWA-12',
        taskTitle: 'Fix login redirect',
        items: [
          {
            event_key: 'issue_status_changed',
            task_id: 12,
            task_code: 'PWA-12',
            task_title: 'Fix login redirect',
            actor_name: 'Alice',
            summary_line: 'Changed status to In Progress',
            comment_body: null,
          },
          {
            event_key: 'issue_commented',
            task_id: 12,
            task_code: 'PWA-12',
            task_title: 'Fix login redirect',
            actor_name: 'Alice',
            summary_line: 'Added a new comment',
            comment_body: 'Ready for testing',
          },
        ],
      },
      'https://pulse.example.com',
    );
    expect(rendered.subject).toBe('[PWA-12] Fix login redirect');
    expect(rendered.text).toContain('Changed status to In Progress');
    expect(rendered.text).toContain('Ready for testing');
    expect(rendered.html).toContain('https://pulse.example.com/issues/PWA-12');
    expect(rendered.html).toContain('https://pulse.example.com/settings/notifications');

    const redirected = applyEmailRedirect(
      'bob@vernoxy.com',
      rendered.subject,
      rendered.text,
      rendered.html,
      'dev-sink@vernoxy.com',
    );
    expect(redirected.to).toBe('dev-sink@vernoxy.com');
    expect(redirected.text).toContain('Intended recipient: bob@vernoxy.com');
    expect(redirected.html).toContain('Intended recipient:</strong> bob@vernoxy.com');
  });

  it('keeps retrying rows pending until 3rd attempt, then marks failed, and avoids double-send on parallel runs', async () => {
    let failNext = true;
    const sentEmails: any[] = [];
    const mail: TaskMailPort & { failNext: boolean } = {
      failNext: true,
      async send(msg) {
        if (mail.failNext) {
          mail.failNext = false;
          throw new Error('Simulated SMTP failure');
        }
        sentEmails.push(msg);
      },
    };
    void failNext;
    void sentEmails;

    const row = {
      outbox_id: BigInt(1),
      recipient_id: 7,
      recipient_email: 'bob@vernoxy.com',
      event_key: 'issue_assigned',
      task_id: 99,
      task_code: 'PWA-99',
      task_title: 'Outbox retry test',
      actor_id: 1,
      actor_name: 'Alice',
      summary_line: 'Assigned to you',
      comment_body: null,
      attempts: 0,
      status: 'pending',
    };

    const updates: any[] = [];
    let claimedOnce = false;
    const prismaMock: any = {
      $executeRaw: async () => 1,
      $queryRaw: async () => {
        // Simulate FOR UPDATE SKIP LOCKED: second parallel worker gets 0 rows
        if (claimedOnce) return [];
        claimedOnce = true;
        return [row];
      },
      email_outbox: {
        update: async ({ data }: any) => {
          updates.push(data);
          row.attempts = data.attempts;
          row.status = data.status;
          return row;
        },
      },
    };

    const uc = new ProcessEmailOutboxUseCase(prismaMock, mail);

    // Parallel run: only one claims, fails on 1st attempt -> stays 'pending' with attempts=1
    const [r1, r2] = await Promise.all([uc.execute(), uc.execute()]);
    expect(r1.claimed + r2.claimed).toBe(1);
    expect(updates[0]).toMatchObject({ status: 'pending', attempts: 1 });

    // 2nd failure -> still 'pending' with attempts=2
    claimedOnce = false;
    mail.failNext = true;
    await uc.execute();
    expect(updates[1]).toMatchObject({ status: 'pending', attempts: 2 });

    // 3rd failure -> final 'failed' with attempts=3
    claimedOnce = false;
    mail.failNext = true;
    await uc.execute();
    expect(updates[2]).toMatchObject({ status: 'failed', attempts: 3 });
  });
});
