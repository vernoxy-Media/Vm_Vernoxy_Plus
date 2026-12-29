import { Module, OnModuleInit } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { PrismaService } from '../../core/prisma/prisma.service';
import { ACCESS_POLICY_TOKEN, AccessPolicy } from '../auth/public-api';
import { AuthModule } from '../auth/auth.module';
import { CreateNotificationUseCase, NotificationsModule } from '../notifications/public-api';
import {
  AddSubTaskUseCase,
  AttachTaskLabelUseCase,
  AutomationDispatchBridge,
  CreateTaskCommentUseCase,
  DetachTaskLabelUseCase,
  GetTaskDetailUseCase,
  MoveTaskStageUseCase,
  SetTaskCustomFieldsUseCase,
  TaskEmailOutboxService,
  TasksModule,
  UpdateTaskUseCase,
} from '../tasks/public-api';
import { ExecuteAutomationUseCase } from './application/use-cases/execute-automation.use-case';
import {
  CreateAutomationRuleUseCase,
  DeleteAutomationRuleUseCase,
  DuplicateAutomationRuleUseCase,
  GetAutomationRuleUseCase,
  ListAutomationAuditLogsUseCase,
  ListAutomationRulesUseCase,
  ListManualAutomationsForIssueUseCase,
  ToggleAutomationRuleUseCase,
  UpdateAutomationRuleUseCase,
} from './application/use-cases/manage-automation-rules.use-cases';
import { AUTOMATION_TOKENS } from './domain/ports/tokens';
import { AutomationQueueJob } from './infrastructure/jobs/automation-queue.job';
import { AutomationScheduledJob } from './infrastructure/jobs/automation-scheduled.job';
import { PrismaAutomationRepository } from './infrastructure/repositories/prisma-automation.repository';
import { AutomationController } from './presentation/controllers/automation.controller';

@Module({
  imports: [PrismaModule, AuthModule, NotificationsModule, TasksModule],
  controllers: [AutomationController],
  providers: [
    {
      provide: PrismaAutomationRepository,
      useFactory: (prisma: PrismaService, accessPolicy: AccessPolicy) =>
        new PrismaAutomationRepository(prisma, accessPolicy),
      inject: [PrismaService, ACCESS_POLICY_TOKEN],
    },
    {
      provide: AUTOMATION_TOKENS.AutomationRepositoryPort,
      useExisting: PrismaAutomationRepository,
    },
    {
      provide: ListAutomationRulesUseCase,
      useFactory: (repo: PrismaAutomationRepository) => new ListAutomationRulesUseCase(repo, repo),
      inject: [PrismaAutomationRepository],
    },
    {
      provide: GetAutomationRuleUseCase,
      useFactory: (repo: PrismaAutomationRepository) => new GetAutomationRuleUseCase(repo, repo),
      inject: [PrismaAutomationRepository],
    },
    {
      provide: CreateAutomationRuleUseCase,
      useFactory: (repo: PrismaAutomationRepository) => new CreateAutomationRuleUseCase(repo, repo),
      inject: [PrismaAutomationRepository],
    },
    {
      provide: UpdateAutomationRuleUseCase,
      useFactory: (repo: PrismaAutomationRepository) => new UpdateAutomationRuleUseCase(repo, repo),
      inject: [PrismaAutomationRepository],
    },
    {
      provide: DeleteAutomationRuleUseCase,
      useFactory: (repo: PrismaAutomationRepository) => new DeleteAutomationRuleUseCase(repo, repo),
      inject: [PrismaAutomationRepository],
    },
    {
      provide: ToggleAutomationRuleUseCase,
      useFactory: (repo: PrismaAutomationRepository) => new ToggleAutomationRuleUseCase(repo, repo),
      inject: [PrismaAutomationRepository],
    },
    {
      provide: DuplicateAutomationRuleUseCase,
      useFactory: (repo: PrismaAutomationRepository) => new DuplicateAutomationRuleUseCase(repo, repo),
      inject: [PrismaAutomationRepository],
    },
    {
      provide: ListAutomationAuditLogsUseCase,
      useFactory: (repo: PrismaAutomationRepository) => new ListAutomationAuditLogsUseCase(repo, repo),
      inject: [PrismaAutomationRepository],
    },
    {
      provide: ListManualAutomationsForIssueUseCase,
      useFactory: (
        repo: PrismaAutomationRepository,
        getTaskDetail: GetTaskDetailUseCase,
        accessPolicy: AccessPolicy,
      ) => new ListManualAutomationsForIssueUseCase(repo, getTaskDetail, accessPolicy),
      inject: [PrismaAutomationRepository, GetTaskDetailUseCase, ACCESS_POLICY_TOKEN],
    },
    {
      provide: ExecuteAutomationUseCase,
      useFactory: (
        repo: PrismaAutomationRepository,
        accessPolicy: AccessPolicy,
        getTaskDetail: GetTaskDetailUseCase,
        moveTaskStage: MoveTaskStageUseCase,
        updateTask: UpdateTaskUseCase,
        attachLabel: AttachTaskLabelUseCase,
        detachLabel: DetachTaskLabelUseCase,
        setCustomFields: SetTaskCustomFieldsUseCase,
        createComment: CreateTaskCommentUseCase,
        addSubTask: AddSubTaskUseCase,
        notifications: CreateNotificationUseCase,
        emailOutbox: TaskEmailOutboxService,
      ) =>
        new ExecuteAutomationUseCase(
          repo,
          repo,
          accessPolicy,
          repo,
          getTaskDetail,
          moveTaskStage,
          updateTask,
          attachLabel,
          detachLabel,
          setCustomFields,
          createComment,
          addSubTask,
          notifications,
          emailOutbox,
        ),
      inject: [
        PrismaAutomationRepository,
        ACCESS_POLICY_TOKEN,
        GetTaskDetailUseCase,
        MoveTaskStageUseCase,
        UpdateTaskUseCase,
        AttachTaskLabelUseCase,
        DetachTaskLabelUseCase,
        SetTaskCustomFieldsUseCase,
        CreateTaskCommentUseCase,
        AddSubTaskUseCase,
        CreateNotificationUseCase,
        TaskEmailOutboxService,
      ],
    },
    AutomationQueueJob,
    AutomationScheduledJob,
  ],
  exports: [ExecuteAutomationUseCase],
})
export class AutomationModule implements OnModuleInit {
  constructor(
    private readonly dispatchBridge: AutomationDispatchBridge,
    private readonly executor: ExecuteAutomationUseCase,
  ) {}

  onModuleInit() {
    this.dispatchBridge.register((eventIds) => this.executor.processEvents(eventIds));
  }
}
