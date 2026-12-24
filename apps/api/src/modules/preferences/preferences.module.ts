import {
  BadRequestException,
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Module,
  Patch,
  Put,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Request } from 'express';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/public-api';
import { PrismaService } from '../../core/prisma/prisma.service';
import {
  ISSUE_EVENT_LABELS,
  ISSUE_NOTIFICATION_EVENTS,
  defaultPreferenceEnabled,
  type EmailDigestMode,
  type IssueNotificationEventKey,
} from '../notifications/public-api';

/** The themes the app offers. The first is the default and is stored as "empty". */
export const APP_THEMES = ['indigo', 'ocean', 'emerald', 'rose', 'amber', 'violet', 'teal', 'slate'] as const;

export class SetThemeDto {
  @ApiProperty({ nullable: true, example: 'ocean', description: `One of: ${APP_THEMES.join(', ')}. Empty goes back to the default.` })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  theme?: string | null;
}

export class NotificationPreferenceItemDto {
  @ApiProperty({ enum: ISSUE_NOTIFICATION_EVENTS })
  @IsIn(ISSUE_NOTIFICATION_EVENTS)
  event_key!: IssueNotificationEventKey;

  @ApiProperty()
  @IsBoolean()
  in_app!: boolean;

  @ApiProperty()
  @IsBoolean()
  email!: boolean;
}

export class UpdateNotificationPreferencesDto {
  @ApiProperty({ enum: ['instant', 'daily_digest', 'never'] })
  @IsIn(['instant', 'daily_digest', 'never'])
  email_digest_mode!: EmailDigestMode;

  @ApiProperty({ type: [NotificationPreferenceItemDto] })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => NotificationPreferenceItemDto)
  preferences!: NotificationPreferenceItemDto[];
}

@ApiTags('Preferences')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('me')
export class PreferencesController {
  constructor(private readonly prisma: PrismaService) {}

  @Patch('theme')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Choose the colour theme of the app (only for yourself)' })
  async setTheme(@Req() req: Request, @Body() dto: SetThemeDto): Promise<void> {
    const wanted = dto.theme?.trim() || null;
    if (wanted && !(APP_THEMES as readonly string[]).includes(wanted)) {
      throw new BadRequestException(`Choose one of: ${APP_THEMES.join(', ')}.`);
    }
    const stored = wanted === APP_THEMES[0] ? null : wanted;
    await this.prisma.employees.update({
      where: { emp_id: req.user!.emp_id },
      data: { ui_theme: stored },
    });
  }

  @Get('notifications/preferences')
  @ApiOperation({ summary: 'Get per-user issue notification preferences (in-app, email, digest mode)' })
  async getNotificationPreferences(@Req() req: Request) {
    const empId = req.user!.emp_id;
    const [emp, rows] = await Promise.all([
      this.prisma.employees.findUnique({
        where: { emp_id: empId },
        select: { email_digest_mode: true },
      }),
      this.prisma.notification_preferences.findMany({
        where: { employee_id: empId },
      }),
    ]);

    const map = new Map<string, boolean>();
    for (const r of rows) {
      map.set(`${r.event_key}:${r.channel}`, r.enabled);
    }

    return {
      email_digest_mode: (emp?.email_digest_mode as EmailDigestMode) || 'instant',
      preferences: ISSUE_NOTIFICATION_EVENTS.map((ev) => ({
        event_key: ev,
        label: ISSUE_EVENT_LABELS[ev],
        in_app: map.get(`${ev}:in_app`) ?? defaultPreferenceEnabled(ev, 'in_app'),
        email: map.get(`${ev}:email`) ?? defaultPreferenceEnabled(ev, 'email'),
      })),
    };
  }

  @Put('notifications/preferences')
  @ApiOperation({ summary: 'Update per-user issue notification preferences' })
  async updateNotificationPreferences(
    @Req() req: Request,
    @Body() dto: UpdateNotificationPreferencesDto,
  ) {
    const empId = req.user!.emp_id;
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.employees.update({
        where: { emp_id: empId },
        data: { email_digest_mode: dto.email_digest_mode },
      });
      for (const p of dto.preferences) {
        for (const channel of ['in_app', 'email'] as const) {
          const enabled = channel === 'in_app' ? p.in_app : p.email;
          await tx.notification_preferences.upsert({
            where: {
              employee_id_event_key_channel: {
                employee_id: empId,
                event_key: p.event_key,
                channel,
              },
            },
            create: {
              employee_id: empId,
              event_key: p.event_key,
              channel,
              enabled,
              updated_at: now,
            },
            update: {
              enabled,
              updated_at: now,
            },
          });
        }
      }
    });

    return this.getNotificationPreferences(req);
  }
}

/** Personal preferences of the signed-in employee. */
@Module({ imports: [AuthModule], controllers: [PreferencesController] })
export class PreferencesModule {}
