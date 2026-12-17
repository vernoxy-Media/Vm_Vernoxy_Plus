import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import type {
  TimeTrackingSettingsEntity,
  TimeTrackingSettingsHistoryEntry,
  TimeTrackingSettingsPort,
} from '../../domain/ports/time-tracking-settings.port';
import { DEFAULT_WORKING_HOURS, normalizeWorkingHoursConfig } from '../../domain/services/duration-format';

const HOURS_KEY = 'time_tracking_working_hours_per_day';
const DAYS_KEY = 'time_tracking_working_days_per_week';

@Injectable()
export class PrismaTimeTrackingSettingsAdapter implements TimeTrackingSettingsPort {
  constructor(private readonly prisma: PrismaService) {}

  async getSettings(): Promise<TimeTrackingSettingsEntity> {
    const rows = await this.prisma.app_settings.findMany({
      where: {
        deleted_at: null,
        setting_key: { in: [HOURS_KEY, DAYS_KEY] },
      },
      select: {
        setting_key: true,
        setting_value: true,
        updated_at: true,
        created_at: true,
      },
    });

    const map = new Map(rows.map((r) => [r.setting_key, r]));
    const hoursRow = map.get(HOURS_KEY);
    const daysRow = map.get(DAYS_KEY);

    const cfg = normalizeWorkingHoursConfig({
      working_hours_per_day: hoursRow ? Number(hoursRow.setting_value) : DEFAULT_WORKING_HOURS.working_hours_per_day,
      working_days_per_week: daysRow ? Number(daysRow.setting_value) : DEFAULT_WORKING_HOURS.working_days_per_week,
    });

    const timestamps = [hoursRow?.updated_at ?? hoursRow?.created_at, daysRow?.updated_at ?? daysRow?.created_at]
      .filter((d): d is Date => d instanceof Date)
      .sort((a, b) => b.getTime() - a.getTime());

    return {
      ...cfg,
      updated_at: timestamps[0] ?? null,
    };
  }

  async updateSettings(input: {
    working_hours_per_day: number;
    working_days_per_week: number;
    actor_emp_id: number;
  }): Promise<TimeTrackingSettingsEntity> {
    return this.prisma.$transaction(async (tx) => {
      const existingRows = await tx.app_settings.findMany({
        where: { deleted_at: null, setting_key: { in: [HOURS_KEY, DAYS_KEY] } },
      });
      const byKey = new Map(existingRows.map((r) => [r.setting_key, r]));

      const prevHours = byKey.get(HOURS_KEY)
        ? Number(byKey.get(HOURS_KEY)!.setting_value)
        : DEFAULT_WORKING_HOURS.working_hours_per_day;
      const prevDays = byKey.get(DAYS_KEY)
        ? Number(byKey.get(DAYS_KEY)!.setting_value)
        : DEFAULT_WORKING_HOURS.working_days_per_week;

      const upsertKey = async (key: string, value: string, description: string): Promise<number> => {
        const current = byKey.get(key);
        if (current) {
          const updated = await tx.app_settings.update({
            where: { setting_id: current.setting_id },
            data: {
              setting_value: value,
              updated_at: new Date(),
              updated_by: input.actor_emp_id,
            },
          });
          return updated.setting_id;
        }
        const created = await tx.app_settings.create({
          data: {
            setting_key: key,
            setting_value: value,
            description,
            created_by: input.actor_emp_id,
            updated_at: new Date(),
            updated_by: input.actor_emp_id,
          },
        });
        return created.setting_id;
      };

      const hoursSettingId = await upsertKey(
        HOURS_KEY,
        String(input.working_hours_per_day),
        'Working hours per day used by Jira-style duration parser/formatter (1d = Xh)',
      );
      await upsertKey(
        DAYS_KEY,
        String(input.working_days_per_week),
        'Working days per week used by Jira-style duration parser/formatter (1w = Xd)',
      );

      if (prevHours !== input.working_hours_per_day || prevDays !== input.working_days_per_week) {
        const summary = `Time tracking working hours updated: ${prevHours}h/day × ${prevDays}d/week → ${input.working_hours_per_day}h/day × ${input.working_days_per_week}d/week`;
        await tx.activity_logs.create({
          data: {
            entity_type: 'APP_SETTING',
            entity_id: hoursSettingId,
            event: 'updated',
            summary,
            details: {
              area: 'time_tracking',
              old_working_hours_per_day: prevHours,
              new_working_hours_per_day: input.working_hours_per_day,
              old_working_days_per_week: prevDays,
              new_working_days_per_week: input.working_days_per_week,
            },
            performed_by: input.actor_emp_id,
          },
        });
      }

      return {
        working_hours_per_day: input.working_hours_per_day,
        working_days_per_week: input.working_days_per_week,
        updated_at: new Date(),
      };
    });
  }

  async getHistory(): Promise<TimeTrackingSettingsHistoryEntry[]> {
    const rows: any[] = await this.prisma.$queryRaw`
      SELECT
        a.log_id::int AS log_id,
        a.summary,
        a.details,
        a.performed_by::int AS performed_by,
        e.name AS performed_by_name,
        a.performed_at
      FROM activity_logs a
      LEFT JOIN employees e ON e.emp_id = a.performed_by
      WHERE a.entity_type = 'APP_SETTING'
        AND a.details->>'area' = 'time_tracking'
      ORDER BY a.performed_at DESC, a.log_id DESC
      LIMIT 50
    `;

    return rows.map((r) => ({
      log_id: Number(r.log_id),
      summary: r.summary,
      details: r.details ?? null,
      performed_by: r.performed_by != null ? Number(r.performed_by) : null,
      performed_by_name: r.performed_by_name ?? null,
      performed_at: new Date(r.performed_at),
    }));
  }
}
