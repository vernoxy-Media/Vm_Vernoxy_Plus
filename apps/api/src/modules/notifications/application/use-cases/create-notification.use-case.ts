import { NotificationEntity } from '../../domain/entities/notification.entity';
import { CreateNotificationInput, NotificationRepositoryPort } from '../../domain/ports/notification.repository.port';
import { EventsService } from '../../../websockets/public-api';
import { notificationLink } from '../../../push/public-api';

/** What the notifications need from the desktop-notification service (the push module). */
export interface DesktopNotifier {
  notify(empIds: number[], payload: { title: string; body: string; url: string; tag?: string }): Promise<void>;
}

export class CreateNotificationUseCase {
  constructor(
    private readonly notificationRepo: NotificationRepositoryPort,
    private readonly eventsService?: EventsService,
    private readonly desktop?: DesktopNotifier,
  ) {}

  /** The same notification on the person's desktop, for when the app is not open. Best effort. */
  private pushToDesktop(
    recipientId: number,
    n: { kind: string; title: string; body?: string | null; entity_type?: string | null; entity_id?: number | null },
  ): void {
    if (!this.desktop) return;
    void this.desktop
      .notify([recipientId], { title: n.title, body: n.body ?? '', url: notificationLink(n.kind, n.entity_id, n.entity_type), tag: `${n.kind}-${n.entity_id ?? ''}` })
      .catch(() => undefined);
  }

  async execute(input: CreateNotificationInput): Promise<NotificationEntity> {
    if (input.event_key && this.notificationRepo.findDisabledInAppRecipients) {
      const disabled = await this.notificationRepo.findDisabledInAppRecipients(
        [input.recipient_id],
        input.event_key,
      );
      if (disabled.has(input.recipient_id)) {
        return {
          notification_id: 0,
          recipient_id: input.recipient_id,
          kind: input.kind,
          title: input.title,
          body: input.body ?? null,
          entity_type: input.entity_type ?? null,
          entity_id: input.entity_id ?? null,
          read_at: null,
          created_at: new Date(),
          created_by: input.created_by ?? null,
        };
      }
    }
    const created = await this.notificationRepo.create(input);
    if (this.eventsService) {
      this.eventsService.emitToUser(created.recipient_id, 'notification:received', created);
    }
    this.pushToDesktop(created.recipient_id, created);
    return created;
  }

  async executeMany(inputs: CreateNotificationInput[]): Promise<number> {
    if (!inputs.length) return 0;

    let filtered = inputs;
    if (this.notificationRepo.findDisabledInAppRecipients) {
      const byEvent = new Map<string, Set<number>>();
      for (const inp of inputs) {
        if (!inp.event_key) continue;
        const set = byEvent.get(inp.event_key) ?? new Set<number>();
        set.add(inp.recipient_id);
        byEvent.set(inp.event_key, set);
      }
      if (byEvent.size > 0) {
        const disabledByEvent = new Map<string, Set<number>>();
        for (const [ev, ids] of byEvent.entries()) {
          const disabled = await this.notificationRepo.findDisabledInAppRecipients(
            Array.from(ids),
            ev as any,
          );
          disabledByEvent.set(ev, disabled);
        }
        filtered = inputs.filter(
          (inp) => !inp.event_key || !disabledByEvent.get(inp.event_key)?.has(inp.recipient_id),
        );
      }
    }
    if (!filtered.length) return 0;

    const count = await this.notificationRepo.createMany(filtered);
    if (this.eventsService) {
      for (const inp of filtered) {
        this.eventsService.emitToUser(inp.recipient_id, 'notification:received', {
          recipient_id: inp.recipient_id,
          kind: inp.kind,
          title: inp.title,
          body: inp.body,
          entity_type: inp.entity_type,
          entity_id: inp.entity_id,
          created_at: new Date().toISOString(),
        });
      }
    }
    for (const inp of filtered) this.pushToDesktop(inp.recipient_id, inp);
    return count;
  }
}

