import { Logger, Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { AttendanceModule } from '../attendance/public-api';
import { AuthModule } from '../auth/auth.module';
import { CalendarModule } from '../calendar/public-api';
import { HomeDashboardModule } from '../home-dashboard/public-api';
import { KnowledgeBaseModule } from '../knowledge-base/public-api';
import { LeaveModule } from '../leave/public-api';
import { NotificationsModule } from '../notifications/public-api';
import { PayrollModule } from '../payroll/public-api';
import { TasksModule } from '../tasks/public-api';
import { AssistantService } from './application/assistant.service';
import { FreeAiAdapter } from './infrastructure/free-ai.adapter';
import { KnowledgeAdapter } from './infrastructure/knowledge.adapter';
import { LiveDataAdapter } from './infrastructure/live-data.adapter';
import { PrismaViewerAdapter } from './infrastructure/prisma-viewer.adapter';
import { WorkLookupRepository } from './infrastructure/work-lookup.repository';
import { AssistantController } from './presentation/assistant.controller';

/** Pulse Assistant: answers questions about the app in English, Hindi and Gujarati, within what the person may see. */
@Module({
  imports: [PrismaModule, AuthModule, AttendanceModule, CalendarModule, HomeDashboardModule, KnowledgeBaseModule, LeaveModule, NotificationsModule, PayrollModule, TasksModule],
  controllers: [AssistantController],
  providers: [
    PrismaViewerAdapter,
    KnowledgeAdapter,
    LiveDataAdapter,
    WorkLookupRepository,
    {
      provide: FreeAiAdapter,
      useFactory: () => {
        const logger = new Logger('Assistant');
        return new FreeAiAdapter(process.env, (m) => logger.warn(m));
      },
    },
    {
      provide: AssistantService,
      useFactory: (viewers: PrismaViewerAdapter, kb: KnowledgeAdapter, live: LiveDataAdapter, ai: FreeAiAdapter) =>
        new AssistantService(viewers, kb, live, ai, Number(process.env.ASSISTANT_AI_DAILY_LIMIT) || 50),
      inject: [PrismaViewerAdapter, KnowledgeAdapter, LiveDataAdapter, FreeAiAdapter],
    },
  ],
})
export class AssistantModule {}
