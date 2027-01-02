import { Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { ACCESS_POLICY_TOKEN, AccessPolicy } from '../auth/public-api';
import { NotificationsModule, CreateNotificationUseCase } from '../notifications/public-api';
import { StorageModule } from '../storage/public-api';
import { AttachmentsModule } from '../attachments/public-api';
import { TaskAudienceService } from './application/services/task-audience.service';
import { ApproverResolverPort } from './domain/ports/approver-resolver.port';
import { TaskClockPort } from './domain/ports/clock.port';
import { EmployeeDirectoryPort } from './domain/ports/employee-directory.port';
import { TaskCommentRepositoryPort } from './domain/ports/task-comment.repository.port';
import { TaskLabelRepositoryPort } from './domain/ports/task-label.repository.port';
import { ProjectEpicRepositoryPort } from './domain/ports/project-epic.repository.port';
import { TaskLinkRepositoryPort } from './domain/ports/task-link.repository.port';
import { TaskWorkLogRepositoryPort } from './domain/ports/task-work-log.repository.port';
import { TimeTrackingSettingsPort } from './domain/ports/time-tracking-settings.port';
import { TaskWatcherRepositoryPort } from './domain/ports/task-watcher.repository.port';
import { TaskRepositoryPort } from './domain/ports/task.repository.port';
import { TASK_TOKENS } from './domain/ports/tokens';
import { ApproverResolverAdapter } from './infrastructure/adapters/approver-resolver.adapter';
import { EmployeeDirectoryAdapter } from './infrastructure/adapters/employee-directory.adapter';
import { TaskSystemClock } from './infrastructure/adapters/system-clock.adapter';
import { PrismaTaskCommentRepository } from './infrastructure/repositories/prisma-task-comment.repository';
import { PrismaTaskLabelRepository } from './infrastructure/repositories/prisma-task-label.repository';
import { PrismaProjectEpicRepository } from './infrastructure/repositories/prisma-project-epic.repository';
import { PrismaTaskLinkRepository } from './infrastructure/repositories/prisma-task-link.repository';
import { PrismaTaskWorkLogRepository } from './infrastructure/repositories/prisma-task-work-log.repository';
import { PrismaTimeTrackingSettingsAdapter } from './infrastructure/adapters/prisma-time-tracking-settings.adapter';
import { PrismaTaskWatcherRepository } from './infrastructure/repositories/prisma-task-watcher.repository';
import { PrismaTaskRepository } from './infrastructure/repositories/prisma-task.repository';
import { CreateTaskUseCase } from './application/use-cases/create-task.use-case';
import { CreateTaskCommentUseCase } from './application/use-cases/create-task-comment.use-case';
import { DeleteTaskCommentUseCase } from './application/use-cases/delete-task-comment.use-case';
import {
  CreateProjectLabelUseCase,
  DeleteProjectLabelUseCase,
  ListProjectLabelsUseCase,
  UpdateProjectLabelUseCase,
} from './application/use-cases/manage-project-labels.use-case';
import {
  AttachTaskLabelUseCase,
  DetachTaskLabelUseCase,
  ListVisibleLabelNamesUseCase,
} from './application/use-cases/manage-task-labels.use-case';
import { UpdateTaskStoryPointsUseCase } from './application/use-cases/update-task-story-points.use-case';
import { UpdateTaskEstimatesUseCase } from './application/use-cases/update-task-estimates.use-case';
import {
  GetTimeTrackingSettingsHistoryUseCase,
  GetTimeTrackingSettingsUseCase,
  UpdateTimeTrackingSettingsUseCase,
} from './application/use-cases/manage-time-tracking-settings.use-case';
import { UpdateTaskIssueTypeUseCase } from './application/use-cases/update-task-issue-type.use-case';
import { CloneTaskUseCase } from './application/use-cases/clone-task.use-case';
import { MoveTaskProjectUseCase } from './application/use-cases/move-task-project.use-case';
import { ResolveIssueKeyUseCase } from './application/use-cases/resolve-issue-key.use-case';
import { UpdateTaskEpicUseCase } from './application/use-cases/update-task-epic.use-case';
import { ReopenTaskUseCase } from './application/use-cases/reopen-task.use-case';
import { ConvertQuickTaskUseCase } from './application/use-cases/convert-quick-task.use-case';
import {
  CreateProjectEpicUseCase,
  DeleteProjectEpicUseCase,
  GetProjectEpicDetailUseCase,
  ListProjectEpicsUseCase,
  UpdateProjectEpicUseCase,
} from './application/use-cases/manage-project-epics.use-case';
import {
  AddTaskWatcherUseCase,
  ListTaskWatchersUseCase,
  ListWatcherCandidatesUseCase,
  RemoveTaskWatcherUseCase,
  UnwatchTaskSelfUseCase,
  WatchTaskSelfUseCase,
} from './application/use-cases/manage-task-watchers.use-case';
import {
  CreateTaskLinkUseCase,
  ListTaskLinksUseCase,
  ListTaskLinkTypesUseCase,
  RemoveTaskLinkUseCase,
  SearchLinkableTasksUseCase,
} from './application/use-cases/manage-task-links.use-case';
import { AddSubTaskUseCase } from './application/use-cases/add-sub-task.use-case';
import { GetAdminBoardUseCase } from './application/use-cases/get-admin-board.use-case';
import { GetAdminSummaryUseCase } from './application/use-cases/get-admin-summary.use-case';
import { GetAssignableEmployeesUseCase } from './application/use-cases/get-assignable-employees.use-case';
import { GetMyBoardUseCase } from './application/use-cases/get-my-board.use-case';
import { GetMySummaryUseCase } from './application/use-cases/get-my-summary.use-case';
import { GetPendingRequestsCountUseCase } from './application/use-cases/get-pending-requests-count.use-case';
import { GetTaskCommentsUseCase } from './application/use-cases/get-task-comments.use-case';
import { GetTaskDetailUseCase } from './application/use-cases/get-task-detail.use-case';
import { GetTaskWorkLogsUseCase } from './application/use-cases/get-task-work-logs.use-case';
import { GetTaskMentionableUseCase } from './application/use-cases/get-task-mentionable.use-case';
import { GetSubTasksUseCase } from './application/use-cases/get-sub-tasks.use-case';
import { MoveTaskStageUseCase } from './application/use-cases/move-task-stage.use-case';
import { ToggleCommentReactionUseCase } from './application/use-cases/toggle-comment-reaction.use-case';
import { TrackWorkSessionUseCase } from './application/use-cases/track-work-session.use-case';
import { ManageTaskWorkLogsUseCase } from './application/use-cases/manage-task-work-logs.use-case';
import { UpdateTaskUseCase } from './application/use-cases/update-task.use-case';
import { UpdateTaskCommentUseCase } from './application/use-cases/update-task-comment.use-case';
import { BulkTasksUseCase } from './application/use-cases/bulk-tasks.use-case';
import { BulkTasksController } from './presentation/controllers/bulk-tasks.controller';
import { TaskCollaborationController } from './presentation/controllers/task-collaboration.controller';
import { TimeTrackingSettingsController } from './presentation/controllers/time-tracking-settings.controller';
import { TimesheetController } from './presentation/controllers/timesheet.controller';
import { MyTimerController } from './presentation/controllers/my-timer.controller';
import { TaskTimerUseCase } from './application/use-cases/task-timer.use-case';
import { PrismaTaskTimerRepository } from './infrastructure/repositories/prisma-task-timer.repository';
import { PrismaBugWorkRepository } from './infrastructure/repositories/prisma-bug-work.repository';
import type { BugWorkRepositoryPort } from './domain/ports/bug-work.repository.port';
import { ForgottenTimerJob } from './infrastructure/jobs/forgotten-timer.job';
import type { TaskTimerRepositoryPort } from './domain/ports/task-timer.repository.port';
import { GetTimesheetUseCase } from './application/use-cases/get-timesheet.use-case';
import { PrismaTimesheetRepository } from './infrastructure/repositories/prisma-timesheet.repository';
import type { TimesheetRepositoryPort } from './domain/ports/timesheet.repository.port';
import { TasksController } from './presentation/controllers/tasks.controller';
import { MyTasksController } from './presentation/controllers/my-tasks.controller';
import {
  IssuesSearchController,
  SavedFiltersController,
} from './presentation/controllers/issues-search.controller';
import { ProjectVersionsController } from './presentation/controllers/project-versions.controller';
import { ProjectComponentsController } from './presentation/controllers/project-components.controller';
import { CustomFieldsController } from './presentation/controllers/custom-fields.controller';
import { TaskRecurrenceController } from './presentation/controllers/task-recurrence.controller';
import { TaskAttachmentsController } from './presentation/controllers/task-attachments.controller';
import { PrismaIssueSearchRepository } from './infrastructure/repositories/prisma-issue-search.repository';
import { PrismaSavedFilterRepository } from './infrastructure/repositories/prisma-saved-filter.repository';
import { PrismaProjectVersionRepository } from './infrastructure/repositories/prisma-project-version.repository';
import { PrismaProjectComponentRepository } from './infrastructure/repositories/prisma-project-component.repository';
import { PrismaCustomFieldRepository } from './infrastructure/repositories/prisma-custom-field.repository';
import { PrismaTaskRecurrenceRepository } from './infrastructure/repositories/prisma-task-recurrence.repository';
import {
  AutomationDispatchBridge,
  PrismaAutomationEventRepository,
} from './infrastructure/repositories/prisma-automation-event.repository';
import { TaskRecurrenceJob } from './infrastructure/jobs/task-recurrence.job';
import { SmtpTaskMailAdapter } from './infrastructure/mail/smtp-task-mail.adapter';
import { EmailOutboxJob } from './infrastructure/jobs/email-outbox.job';
import { TaskDueDigestJob } from './infrastructure/jobs/task-due-digest.job';
import { TaskEmailOutboxService } from './application/services/task-email-outbox.service';
import { ProcessEmailOutboxUseCase } from './application/use-cases/process-email-outbox.use-case';
import type { TaskMailPort } from './domain/ports/task-mail.port';
import { PrismaService } from '../../core/prisma/prisma.service';
import type {
  IssueSearchRepositoryPort,
  SavedFilterRepositoryPort,
} from './domain/ports/issue-search.repository.port';
import type { ProjectVersionRepositoryPort } from './domain/ports/project-version.repository.port';
import type { ProjectComponentRepositoryPort } from './domain/ports/project-component.repository.port';
import type { CustomFieldRepositoryPort } from './domain/ports/custom-field.repository.port';
import type { TaskRecurrenceRepositoryPort } from './domain/ports/task-recurrence.repository.port';
import {
  CreateSavedFilterUseCase,
  DeleteSavedFilterUseCase,
  ExportIssuesUseCase,
  GetIssueFilterOptionsUseCase,
  ListSavedFiltersUseCase,
  SearchIssuesUseCase,
  StarSavedFilterUseCase,
  UpdateSavedFilterUseCase,
} from './application/use-cases/issue-search.use-cases';
import {
  CreateProjectVersionUseCase,
  DeleteProjectVersionUseCase,
  GetVersionReleaseNotesUseCase,
  ListProjectVersionsUseCase,
  ReleaseProjectVersionUseCase,
  SetTaskFixVersionUseCase,
  UpdateProjectVersionUseCase,
} from './application/use-cases/project-versions.use-cases';
import {
  CreateProjectComponentUseCase,
  DeleteProjectComponentUseCase,
  ListProjectComponentsUseCase,
  SetTaskComponentsUseCase,
  UpdateProjectComponentUseCase,
} from './application/use-cases/project-components.use-cases';
import {
  CreateProjectCustomFieldUseCase,
  DeleteProjectCustomFieldUseCase,
  GetTaskCustomFieldsUseCase,
  ListProjectCustomFieldsUseCase,
  ReorderProjectCustomFieldsUseCase,
  SetTaskCustomFieldsUseCase,
  UpdateProjectCustomFieldUseCase,
} from './application/use-cases/custom-fields.use-cases';
import {
  DeleteTaskRecurrenceUseCase,
  GetTaskRecurrenceUseCase,
  ListProjectRecurrencesUseCase,
  ProcessTaskRecurrencesUseCase,
  UpdateTaskRecurrenceStatusUseCase,
  UpsertTaskRecurrenceUseCase,
} from './application/use-cases/task-recurrence.use-cases';
import { TaskManagementGuard } from './presentation/guards/task-management.guard';
import { ManagerScopeService } from './application/services/manager-scope.service';
import { ProjectScopeAdapter } from './infrastructure/adapters/project-scope.adapter';
import { ProjectScopePort } from './domain/ports/project-scope.port';

@Module({
  imports: [PrismaModule, AuthModule, NotificationsModule, StorageModule, AttachmentsModule],
  controllers: [
    TasksController,
    MyTasksController,
    BulkTasksController,
    TaskCollaborationController,
    TimeTrackingSettingsController,
    TimesheetController,
    MyTimerController,
    IssuesSearchController,
    SavedFiltersController,
    ProjectVersionsController,
    ProjectComponentsController,
    CustomFieldsController,
    TaskRecurrenceController,
    TaskAttachmentsController,
  ],
  providers: [
    TaskManagementGuard,
    TaskRecurrenceJob,
    {
      provide: TaskEmailOutboxService,
      useFactory: (prisma: PrismaService) => new TaskEmailOutboxService(prisma),
      inject: [PrismaService],
    },
    AutomationDispatchBridge,
    {
      provide: TASK_TOKENS.AutomationDispatchPort,
      useExisting: AutomationDispatchBridge,
    },
    {
      provide: TASK_TOKENS.AutomationEventQueuePort,
      useClass: PrismaAutomationEventRepository,
    },
    EmailOutboxJob,
    TaskDueDigestJob,
    {
      provide: TASK_TOKENS.TaskMailPort,
      useClass: SmtpTaskMailAdapter,
    },
    {
      provide: ProcessEmailOutboxUseCase,
      useFactory: (prisma: PrismaService, mail: TaskMailPort) =>
        new ProcessEmailOutboxUseCase(prisma, mail),
      inject: [PrismaService, TASK_TOKENS.TaskMailPort],
    },
    {
      provide: TASK_TOKENS.TaskRecurrenceRepository,
      useClass: PrismaTaskRecurrenceRepository,
    },
    {
      provide: TASK_TOKENS.CustomFieldRepository,
      useClass: PrismaCustomFieldRepository,
    },
    {
      provide: TASK_TOKENS.ProjectScope,
      useClass: ProjectScopeAdapter,
    },
    {
      provide: ManagerScopeService,
      useFactory: (repo: TaskRepositoryPort, scope: ProjectScopePort) => new ManagerScopeService(repo, scope),
      inject: [TASK_TOKENS.TaskRepository, TASK_TOKENS.ProjectScope],
    },
    {
      provide: TASK_TOKENS.Clock,
      useClass: TaskSystemClock,
    },
    {
      provide: TASK_TOKENS.ApproverResolver,
      useClass: ApproverResolverAdapter,
    },
    {
      provide: TASK_TOKENS.EmployeeDirectory,
      useClass: EmployeeDirectoryAdapter,
    },
    {
      provide: TASK_TOKENS.TaskRepository,
      useClass: PrismaTaskRepository,
    },
    {
      provide: TASK_TOKENS.TaskCommentRepository,
      useClass: PrismaTaskCommentRepository,
    },
    {
      provide: TASK_TOKENS.TaskLabelRepository,
      useClass: PrismaTaskLabelRepository,
    },
    {
      provide: TASK_TOKENS.ProjectEpicRepository,
      useClass: PrismaProjectEpicRepository,
    },
    {
      provide: TASK_TOKENS.TaskWatcherRepository,
      useClass: PrismaTaskWatcherRepository,
    },
    {
      provide: TASK_TOKENS.TaskLinkRepository,
      useClass: PrismaTaskLinkRepository,
    },
    {
      provide: TASK_TOKENS.TaskWorkLogRepository,
      useClass: PrismaTaskWorkLogRepository,
    },
    {
      provide: TASK_TOKENS.TimeTrackingSettings,
      useClass: PrismaTimeTrackingSettingsAdapter,
    },
    { provide: TASK_TOKENS.TimesheetRepository, useClass: PrismaTimesheetRepository },
    { provide: TASK_TOKENS.TaskTimerRepository, useClass: PrismaTaskTimerRepository },
    { provide: TASK_TOKENS.BugWorkRepository, useClass: PrismaBugWorkRepository },
    { provide: TASK_TOKENS.IssueSearchRepository, useClass: PrismaIssueSearchRepository },
    { provide: TASK_TOKENS.SavedFilterRepository, useClass: PrismaSavedFilterRepository },
    { provide: TASK_TOKENS.ProjectVersionRepository, useClass: PrismaProjectVersionRepository },
    { provide: TASK_TOKENS.ProjectComponentRepository, useClass: PrismaProjectComponentRepository },
    {
      provide: SearchIssuesUseCase,
      useFactory: (repo: IssueSearchRepositoryPort, policy: AccessPolicy) =>
        new SearchIssuesUseCase(repo, policy),
      inject: [TASK_TOKENS.IssueSearchRepository, ACCESS_POLICY_TOKEN],
    },
    {
      provide: ExportIssuesUseCase,
      useFactory: (repo: IssueSearchRepositoryPort, policy: AccessPolicy) =>
        new ExportIssuesUseCase(repo, policy),
      inject: [TASK_TOKENS.IssueSearchRepository, ACCESS_POLICY_TOKEN],
    },
    {
      provide: GetIssueFilterOptionsUseCase,
      useFactory: (repo: IssueSearchRepositoryPort, policy: AccessPolicy) =>
        new GetIssueFilterOptionsUseCase(repo, policy),
      inject: [TASK_TOKENS.IssueSearchRepository, ACCESS_POLICY_TOKEN],
    },
    {
      provide: ListSavedFiltersUseCase,
      useFactory: (repo: SavedFilterRepositoryPort, policy: AccessPolicy) =>
        new ListSavedFiltersUseCase(repo, policy),
      inject: [TASK_TOKENS.SavedFilterRepository, ACCESS_POLICY_TOKEN],
    },
    {
      provide: CreateSavedFilterUseCase,
      useFactory: (
        repo: SavedFilterRepositoryPort,
        projectScope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new CreateSavedFilterUseCase(repo, projectScope, policy),
      inject: [
        TASK_TOKENS.SavedFilterRepository,
        TASK_TOKENS.ProjectScope,
        ACCESS_POLICY_TOKEN,
      ],
    },
    {
      provide: UpdateSavedFilterUseCase,
      useFactory: (
        repo: SavedFilterRepositoryPort,
        projectScope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new UpdateSavedFilterUseCase(repo, projectScope, policy),
      inject: [
        TASK_TOKENS.SavedFilterRepository,
        TASK_TOKENS.ProjectScope,
        ACCESS_POLICY_TOKEN,
      ],
    },
    {
      provide: DeleteSavedFilterUseCase,
      useFactory: (repo: SavedFilterRepositoryPort, policy: AccessPolicy) =>
        new DeleteSavedFilterUseCase(repo, policy),
      inject: [TASK_TOKENS.SavedFilterRepository, ACCESS_POLICY_TOKEN],
    },
    {
      provide: StarSavedFilterUseCase,
      useFactory: (repo: SavedFilterRepositoryPort, policy: AccessPolicy) =>
        new StarSavedFilterUseCase(repo, policy),
      inject: [TASK_TOKENS.SavedFilterRepository, ACCESS_POLICY_TOKEN],
    },
    {
      provide: TaskTimerUseCase,
      useFactory: (
        timers: TaskTimerRepositoryPort,
        repo: TaskRepositoryPort,
        notif: CreateNotificationUseCase,
        workLogRepo: TaskWorkLogRepositoryPort,
        settings: TimeTrackingSettingsPort,
        bugs: BugWorkRepositoryPort,
      ) => new TaskTimerUseCase(timers, repo, notif, workLogRepo, settings, bugs),
      inject: [
        TASK_TOKENS.TaskTimerRepository,
        TASK_TOKENS.TaskRepository,
        CreateNotificationUseCase,
        TASK_TOKENS.TaskWorkLogRepository,
        TASK_TOKENS.TimeTrackingSettings,
        TASK_TOKENS.BugWorkRepository,
      ],
    },
    ForgottenTimerJob,
    {
      provide: GetTimesheetUseCase,
      useFactory: (repo: TimesheetRepositoryPort, settings: TimeTrackingSettingsPort) => new GetTimesheetUseCase(repo, settings),
      inject: [TASK_TOKENS.TimesheetRepository, TASK_TOKENS.TimeTrackingSettings],
    },
    {
      provide: GetTimeTrackingSettingsUseCase,
      useFactory: (settings: TimeTrackingSettingsPort) => new GetTimeTrackingSettingsUseCase(settings),
      inject: [TASK_TOKENS.TimeTrackingSettings],
    },
    {
      provide: UpdateTimeTrackingSettingsUseCase,
      useFactory: (settings: TimeTrackingSettingsPort) => new UpdateTimeTrackingSettingsUseCase(settings),
      inject: [TASK_TOKENS.TimeTrackingSettings],
    },
    {
      provide: GetTimeTrackingSettingsHistoryUseCase,
      useFactory: (settings: TimeTrackingSettingsPort) =>
        new GetTimeTrackingSettingsHistoryUseCase(settings),
      inject: [TASK_TOKENS.TimeTrackingSettings],
    },
    {
      provide: CreateTaskUseCase,
      useFactory: (
        repo: TaskRepositoryPort,
        dir: EmployeeDirectoryPort,
        clock: TaskClockPort,
        notif: CreateNotificationUseCase,
        epicRepo: ProjectEpicRepositoryPort,
        timeSettings: TimeTrackingSettingsPort,
        versionRepo: ProjectVersionRepositoryPort,
        componentRepo: ProjectComponentRepositoryPort,
        projectScope: ProjectScopePort,
        customFieldRepo: CustomFieldRepositoryPort,
        emailOutbox: TaskEmailOutboxService,
      ) =>
        new CreateTaskUseCase(
          repo,
          dir,
          clock,
          notif,
          epicRepo,
          timeSettings,
          versionRepo,
          componentRepo,
          projectScope,
          customFieldRepo,
          emailOutbox,
        ),
      inject: [
        TASK_TOKENS.TaskRepository,
        TASK_TOKENS.EmployeeDirectory,
        TASK_TOKENS.Clock,
        CreateNotificationUseCase,
        TASK_TOKENS.ProjectEpicRepository,
        TASK_TOKENS.TimeTrackingSettings,
        TASK_TOKENS.ProjectVersionRepository,
        TASK_TOKENS.ProjectComponentRepository,
        TASK_TOKENS.ProjectScope,
        TASK_TOKENS.CustomFieldRepository,
        TaskEmailOutboxService,
      ],
    },
    {
      provide: GetTaskDetailUseCase,
      useFactory: (repo: TaskRepositoryPort) => new GetTaskDetailUseCase(repo),
      inject: [TASK_TOKENS.TaskRepository],
    },
    {
      provide: GetSubTasksUseCase,
      useFactory: (repo: TaskRepositoryPort) => new GetSubTasksUseCase(repo),
      inject: [TASK_TOKENS.TaskRepository],
    },
    {
      provide: AddSubTaskUseCase,
      useFactory: (repo: TaskRepositoryPort, dir: EmployeeDirectoryPort, notif: CreateNotificationUseCase) =>
        new AddSubTaskUseCase(repo, dir, notif),
      inject: [TASK_TOKENS.TaskRepository, TASK_TOKENS.EmployeeDirectory, CreateNotificationUseCase],
    },
    {
      provide: UpdateTaskUseCase,
      useFactory: (
        repo: TaskRepositoryPort,
        dir: EmployeeDirectoryPort,
        notif: CreateNotificationUseCase,
        watcherRepo: TaskWatcherRepositoryPort,
        audience: TaskAudienceService,
        epicRepo: ProjectEpicRepositoryPort,
        timeSettings: TimeTrackingSettingsPort,
        versionRepo: ProjectVersionRepositoryPort,
        componentRepo: ProjectComponentRepositoryPort,
        emailOutbox: TaskEmailOutboxService,
      ) =>
        new UpdateTaskUseCase(
          repo,
          dir,
          notif,
          watcherRepo,
          audience,
          epicRepo,
          timeSettings,
          versionRepo,
          componentRepo,
          emailOutbox,
        ),
      inject: [
        TASK_TOKENS.TaskRepository,
        TASK_TOKENS.EmployeeDirectory,
        CreateNotificationUseCase,
        TASK_TOKENS.TaskWatcherRepository,
        TaskAudienceService,
        TASK_TOKENS.ProjectEpicRepository,
        TASK_TOKENS.TimeTrackingSettings,
        TASK_TOKENS.ProjectVersionRepository,
        TASK_TOKENS.ProjectComponentRepository,
        TaskEmailOutboxService,
      ],
    },
    {
      provide: MoveTaskStageUseCase,
      useFactory: (
        repo: TaskRepositoryPort,
        resolver: ApproverResolverPort,
        notif: CreateNotificationUseCase,
        watcherRepo: TaskWatcherRepositoryPort,
        audience: TaskAudienceService,
        emailOutbox: TaskEmailOutboxService,
      ) => new MoveTaskStageUseCase(repo, resolver, notif, watcherRepo, audience, emailOutbox),
      inject: [
        TASK_TOKENS.TaskRepository,
        TASK_TOKENS.ApproverResolver,
        CreateNotificationUseCase,
        TASK_TOKENS.TaskWatcherRepository,
        TaskAudienceService,
        TaskEmailOutboxService,
      ],
    },
    {
      provide: TrackWorkSessionUseCase,
      useFactory: (
        repo: TaskRepositoryPort,
        resolver: ApproverResolverPort,
        notif: CreateNotificationUseCase,
        watcherRepo: TaskWatcherRepositoryPort,
        audience: TaskAudienceService,
        workLogRepo: TaskWorkLogRepositoryPort,
        bugs: BugWorkRepositoryPort,
      ) => new TrackWorkSessionUseCase(repo, resolver, notif, watcherRepo, audience, workLogRepo, bugs),
      inject: [
        TASK_TOKENS.TaskRepository,
        TASK_TOKENS.ApproverResolver,
        CreateNotificationUseCase,
        TASK_TOKENS.TaskWatcherRepository,
        TaskAudienceService,
        TASK_TOKENS.TaskWorkLogRepository,
        TASK_TOKENS.BugWorkRepository,
      ],
    },
    {
      provide: ManageTaskWorkLogsUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        workLogRepo: TaskWorkLogRepositoryPort,
        repo: TaskRepositoryPort,
        notif: CreateNotificationUseCase,
        timeSettings: TimeTrackingSettingsPort,
      ) => new ManageTaskWorkLogsUseCase(getDetail, workLogRepo, repo, notif, timeSettings),
      inject: [
        GetTaskDetailUseCase,
        TASK_TOKENS.TaskWorkLogRepository,
        TASK_TOKENS.TaskRepository,
        CreateNotificationUseCase,
        TASK_TOKENS.TimeTrackingSettings,
      ],
    },
    {
      provide: GetAdminBoardUseCase,
      useFactory: (repo: TaskRepositoryPort) => new GetAdminBoardUseCase(repo),
      inject: [TASK_TOKENS.TaskRepository],
    },
    {
      provide: GetMyBoardUseCase,
      useFactory: (repo: TaskRepositoryPort) => new GetMyBoardUseCase(repo),
      inject: [TASK_TOKENS.TaskRepository],
    },
    {
      provide: GetAdminSummaryUseCase,
      useFactory: (repo: TaskRepositoryPort) => new GetAdminSummaryUseCase(repo),
      inject: [TASK_TOKENS.TaskRepository],
    },
    {
      provide: GetMySummaryUseCase,
      useFactory: (repo: TaskRepositoryPort) => new GetMySummaryUseCase(repo),
      inject: [TASK_TOKENS.TaskRepository],
    },
    {
      provide: GetPendingRequestsCountUseCase,
      useFactory: (repo: TaskRepositoryPort) => new GetPendingRequestsCountUseCase(repo),
      inject: [TASK_TOKENS.TaskRepository],
    },
    {
      provide: GetAssignableEmployeesUseCase,
      useFactory: (dir: EmployeeDirectoryPort) => new GetAssignableEmployeesUseCase(dir),
      inject: [TASK_TOKENS.EmployeeDirectory],
    },
    {
      provide: TaskAudienceService,
      useFactory: (
        repo: TaskCommentRepositoryPort,
        approverResolver: ApproverResolverPort,
        accessPolicy: AccessPolicy,
      ) => new TaskAudienceService(repo, approverResolver, accessPolicy),
      inject: [TASK_TOKENS.TaskCommentRepository, TASK_TOKENS.ApproverResolver, ACCESS_POLICY_TOKEN],
    },
    {
      provide: GetTaskCommentsUseCase,
      useFactory: (getDetail: GetTaskDetailUseCase, repo: TaskCommentRepositoryPort) =>
        new GetTaskCommentsUseCase(getDetail, repo),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskCommentRepository],
    },
    {
      provide: GetTaskMentionableUseCase,
      useFactory: (getDetail: GetTaskDetailUseCase, audience: TaskAudienceService) =>
        new GetTaskMentionableUseCase(getDetail, audience),
      inject: [GetTaskDetailUseCase, TaskAudienceService],
    },
    {
      provide: CreateTaskCommentUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        repo: TaskCommentRepositoryPort,
        audience: TaskAudienceService,
        notif: CreateNotificationUseCase,
        watcherRepo: TaskWatcherRepositoryPort,
        emailOutbox: TaskEmailOutboxService,
      ) => new CreateTaskCommentUseCase(getDetail, repo, audience, notif, watcherRepo, emailOutbox),
      inject: [
        GetTaskDetailUseCase,
        TASK_TOKENS.TaskCommentRepository,
        TaskAudienceService,
        CreateNotificationUseCase,
        TASK_TOKENS.TaskWatcherRepository,
        TaskEmailOutboxService,
      ],
    },
    {
      provide: UpdateTaskCommentUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        repo: TaskCommentRepositoryPort,
        audience: TaskAudienceService,
        notif: CreateNotificationUseCase,
        watcherRepo: TaskWatcherRepositoryPort,
      ) => new UpdateTaskCommentUseCase(getDetail, repo, audience, notif, watcherRepo),
      inject: [
        GetTaskDetailUseCase,
        TASK_TOKENS.TaskCommentRepository,
        TaskAudienceService,
        CreateNotificationUseCase,
        TASK_TOKENS.TaskWatcherRepository,
      ],
    },
    {
      provide: DeleteTaskCommentUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        repo: TaskCommentRepositoryPort,
        audience: TaskAudienceService,
      ) => new DeleteTaskCommentUseCase(getDetail, repo, audience),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskCommentRepository, TaskAudienceService],
    },
    {
      provide: ToggleCommentReactionUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        repo: TaskCommentRepositoryPort,
        audience: TaskAudienceService,
      ) => new ToggleCommentReactionUseCase(getDetail, repo, audience),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskCommentRepository, TaskAudienceService],
    },
    {
      provide: ListProjectLabelsUseCase,
      useFactory: (repo: TaskLabelRepositoryPort) => new ListProjectLabelsUseCase(repo),
      inject: [TASK_TOKENS.TaskLabelRepository],
    },
    {
      provide: CreateProjectLabelUseCase,
      useFactory: (repo: TaskLabelRepositoryPort) => new CreateProjectLabelUseCase(repo),
      inject: [TASK_TOKENS.TaskLabelRepository],
    },
    {
      provide: UpdateProjectLabelUseCase,
      useFactory: (repo: TaskLabelRepositoryPort) => new UpdateProjectLabelUseCase(repo),
      inject: [TASK_TOKENS.TaskLabelRepository],
    },
    {
      provide: DeleteProjectLabelUseCase,
      useFactory: (repo: TaskLabelRepositoryPort) => new DeleteProjectLabelUseCase(repo),
      inject: [TASK_TOKENS.TaskLabelRepository],
    },
    {
      provide: AttachTaskLabelUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        repo: TaskLabelRepositoryPort,
        audience: TaskAudienceService,
      ) => new AttachTaskLabelUseCase(getDetail, repo, audience),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskLabelRepository, TaskAudienceService],
    },
    {
      provide: DetachTaskLabelUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        repo: TaskLabelRepositoryPort,
        audience: TaskAudienceService,
      ) => new DetachTaskLabelUseCase(getDetail, repo, audience),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskLabelRepository, TaskAudienceService],
    },
    {
      provide: ListVisibleLabelNamesUseCase,
      useFactory: (repo: TaskLabelRepositoryPort) => new ListVisibleLabelNamesUseCase(repo),
      inject: [TASK_TOKENS.TaskLabelRepository],
    },
    {
      provide: ListTaskWatchersUseCase,
      useFactory: (getDetail: GetTaskDetailUseCase, repo: TaskWatcherRepositoryPort) =>
        new ListTaskWatchersUseCase(getDetail, repo),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskWatcherRepository],
    },
    {
      provide: ListWatcherCandidatesUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        repo: TaskWatcherRepositoryPort,
        audience: TaskAudienceService,
      ) => new ListWatcherCandidatesUseCase(getDetail, repo, audience),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskWatcherRepository, TaskAudienceService],
    },
    {
      provide: WatchTaskSelfUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        repo: TaskWatcherRepositoryPort,
        audience: TaskAudienceService,
      ) => new WatchTaskSelfUseCase(getDetail, repo, audience),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskWatcherRepository, TaskAudienceService],
    },
    {
      provide: UnwatchTaskSelfUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        repo: TaskWatcherRepositoryPort,
        audience: TaskAudienceService,
      ) => new UnwatchTaskSelfUseCase(getDetail, repo, audience),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskWatcherRepository, TaskAudienceService],
    },
    {
      provide: AddTaskWatcherUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        repo: TaskWatcherRepositoryPort,
        audience: TaskAudienceService,
      ) => new AddTaskWatcherUseCase(getDetail, repo, audience),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskWatcherRepository, TaskAudienceService],
    },
    {
      provide: RemoveTaskWatcherUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        repo: TaskWatcherRepositoryPort,
        audience: TaskAudienceService,
      ) => new RemoveTaskWatcherUseCase(getDetail, repo, audience),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskWatcherRepository, TaskAudienceService],
    },
    {
      provide: ListTaskLinkTypesUseCase,
      useFactory: (repo: TaskLinkRepositoryPort) => new ListTaskLinkTypesUseCase(repo),
      inject: [TASK_TOKENS.TaskLinkRepository],
    },
    {
      provide: SearchLinkableTasksUseCase,
      useFactory: (repo: TaskLinkRepositoryPort) => new SearchLinkableTasksUseCase(repo),
      inject: [TASK_TOKENS.TaskLinkRepository],
    },
    {
      provide: ListTaskLinksUseCase,
      useFactory: (getDetail: GetTaskDetailUseCase, repo: TaskLinkRepositoryPort) =>
        new ListTaskLinksUseCase(getDetail, repo),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskLinkRepository],
    },
    {
      provide: CreateTaskLinkUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        repo: TaskLinkRepositoryPort,
        audience: TaskAudienceService,
        notif: CreateNotificationUseCase,
        watcherRepo: TaskWatcherRepositoryPort,
      ) => new CreateTaskLinkUseCase(getDetail, repo, audience, notif, watcherRepo),
      inject: [
        GetTaskDetailUseCase,
        TASK_TOKENS.TaskLinkRepository,
        TaskAudienceService,
        CreateNotificationUseCase,
        TASK_TOKENS.TaskWatcherRepository,
      ],
    },
    {
      provide: RemoveTaskLinkUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        repo: TaskLinkRepositoryPort,
        audience: TaskAudienceService,
      ) => new RemoveTaskLinkUseCase(getDetail, repo, audience),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskLinkRepository, TaskAudienceService],
    },
    {
      provide: UpdateTaskStoryPointsUseCase,
      useFactory: (getDetail: GetTaskDetailUseCase, repo: TaskRepositoryPort) =>
        new UpdateTaskStoryPointsUseCase(getDetail, repo),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskRepository],
    },
    {
      provide: UpdateTaskIssueTypeUseCase,
      useFactory: (getDetail: GetTaskDetailUseCase, repo: TaskRepositoryPort) =>
        new UpdateTaskIssueTypeUseCase(getDetail, repo),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskRepository],
    },
    {
      provide: CloneTaskUseCase,
      useFactory: (getDetail: GetTaskDetailUseCase, repo: TaskRepositoryPort) =>
        new CloneTaskUseCase(getDetail, repo),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskRepository],
    },
    {
      provide: MoveTaskProjectUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        repo: TaskRepositoryPort,
        emailOutbox: TaskEmailOutboxService,
      ) => new MoveTaskProjectUseCase(getDetail, repo, emailOutbox),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskRepository, TaskEmailOutboxService],
    },
    {
      provide: ResolveIssueKeyUseCase,
      useFactory: (repo: TaskRepositoryPort, getDetail: GetTaskDetailUseCase) =>
        new ResolveIssueKeyUseCase(repo, getDetail),
      inject: [TASK_TOKENS.TaskRepository, GetTaskDetailUseCase],
    },
    {
      provide: ListProjectEpicsUseCase,
      useFactory: (repo: ProjectEpicRepositoryPort) => new ListProjectEpicsUseCase(repo),
      inject: [TASK_TOKENS.ProjectEpicRepository],
    },
    {
      provide: GetProjectEpicDetailUseCase,
      useFactory: (repo: ProjectEpicRepositoryPort) => new GetProjectEpicDetailUseCase(repo),
      inject: [TASK_TOKENS.ProjectEpicRepository],
    },
    {
      provide: CreateProjectEpicUseCase,
      useFactory: (repo: ProjectEpicRepositoryPort) => new CreateProjectEpicUseCase(repo),
      inject: [TASK_TOKENS.ProjectEpicRepository],
    },
    {
      provide: UpdateProjectEpicUseCase,
      useFactory: (repo: ProjectEpicRepositoryPort) => new UpdateProjectEpicUseCase(repo),
      inject: [TASK_TOKENS.ProjectEpicRepository],
    },
    {
      provide: DeleteProjectEpicUseCase,
      useFactory: (repo: ProjectEpicRepositoryPort) => new DeleteProjectEpicUseCase(repo),
      inject: [TASK_TOKENS.ProjectEpicRepository],
    },
    {
      provide: UpdateTaskEpicUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        taskRepo: TaskRepositoryPort,
        epicRepo: ProjectEpicRepositoryPort,
      ) => new UpdateTaskEpicUseCase(getDetail, taskRepo, epicRepo),
      inject: [
        GetTaskDetailUseCase,
        TASK_TOKENS.TaskRepository,
        TASK_TOKENS.ProjectEpicRepository,
      ],
    },
    {
      provide: ListProjectVersionsUseCase,
      useFactory: (
        repo: ProjectVersionRepositoryPort,
        projectScope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new ListProjectVersionsUseCase(repo, projectScope, policy),
      inject: [
        TASK_TOKENS.ProjectVersionRepository,
        TASK_TOKENS.ProjectScope,
        ACCESS_POLICY_TOKEN,
      ],
    },
    {
      provide: CreateProjectVersionUseCase,
      useFactory: (
        repo: ProjectVersionRepositoryPort,
        projectScope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new CreateProjectVersionUseCase(repo, projectScope, policy),
      inject: [
        TASK_TOKENS.ProjectVersionRepository,
        TASK_TOKENS.ProjectScope,
        ACCESS_POLICY_TOKEN,
      ],
    },
    {
      provide: UpdateProjectVersionUseCase,
      useFactory: (
        repo: ProjectVersionRepositoryPort,
        projectScope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new UpdateProjectVersionUseCase(repo, projectScope, policy),
      inject: [
        TASK_TOKENS.ProjectVersionRepository,
        TASK_TOKENS.ProjectScope,
        ACCESS_POLICY_TOKEN,
      ],
    },
    {
      provide: ReleaseProjectVersionUseCase,
      useFactory: (
        repo: ProjectVersionRepositoryPort,
        projectScope: ProjectScopePort,
        policy: AccessPolicy,
        notif: CreateNotificationUseCase,
      ) => new ReleaseProjectVersionUseCase(repo, projectScope, policy, notif),
      inject: [
        TASK_TOKENS.ProjectVersionRepository,
        TASK_TOKENS.ProjectScope,
        ACCESS_POLICY_TOKEN,
        CreateNotificationUseCase,
      ],
    },
    {
      provide: DeleteProjectVersionUseCase,
      useFactory: (
        repo: ProjectVersionRepositoryPort,
        projectScope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new DeleteProjectVersionUseCase(repo, projectScope, policy),
      inject: [
        TASK_TOKENS.ProjectVersionRepository,
        TASK_TOKENS.ProjectScope,
        ACCESS_POLICY_TOKEN,
      ],
    },
    {
      provide: GetVersionReleaseNotesUseCase,
      useFactory: (
        repo: ProjectVersionRepositoryPort,
        projectScope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new GetVersionReleaseNotesUseCase(repo, projectScope, policy),
      inject: [
        TASK_TOKENS.ProjectVersionRepository,
        TASK_TOKENS.ProjectScope,
        ACCESS_POLICY_TOKEN,
      ],
    },
    {
      provide: SetTaskFixVersionUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        repo: ProjectVersionRepositoryPort,
        policy: AccessPolicy,
      ) => new SetTaskFixVersionUseCase(getDetail, repo, policy),
      inject: [
        GetTaskDetailUseCase,
        TASK_TOKENS.ProjectVersionRepository,
        ACCESS_POLICY_TOKEN,
      ],
    },
    {
      provide: ListProjectComponentsUseCase,
      useFactory: (
        repo: ProjectComponentRepositoryPort,
        projectScope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new ListProjectComponentsUseCase(repo, projectScope, policy),
      inject: [
        TASK_TOKENS.ProjectComponentRepository,
        TASK_TOKENS.ProjectScope,
        ACCESS_POLICY_TOKEN,
      ],
    },
    {
      provide: CreateProjectComponentUseCase,
      useFactory: (
        repo: ProjectComponentRepositoryPort,
        projectScope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new CreateProjectComponentUseCase(repo, projectScope, policy),
      inject: [
        TASK_TOKENS.ProjectComponentRepository,
        TASK_TOKENS.ProjectScope,
        ACCESS_POLICY_TOKEN,
      ],
    },
    {
      provide: UpdateProjectComponentUseCase,
      useFactory: (
        repo: ProjectComponentRepositoryPort,
        projectScope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new UpdateProjectComponentUseCase(repo, projectScope, policy),
      inject: [
        TASK_TOKENS.ProjectComponentRepository,
        TASK_TOKENS.ProjectScope,
        ACCESS_POLICY_TOKEN,
      ],
    },
    {
      provide: DeleteProjectComponentUseCase,
      useFactory: (
        repo: ProjectComponentRepositoryPort,
        projectScope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new DeleteProjectComponentUseCase(repo, projectScope, policy),
      inject: [
        TASK_TOKENS.ProjectComponentRepository,
        TASK_TOKENS.ProjectScope,
        ACCESS_POLICY_TOKEN,
      ],
    },
    {
      provide: SetTaskComponentsUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        repo: ProjectComponentRepositoryPort,
        policy: AccessPolicy,
      ) => new SetTaskComponentsUseCase(getDetail, repo, policy),
      inject: [
        GetTaskDetailUseCase,
        TASK_TOKENS.ProjectComponentRepository,
        ACCESS_POLICY_TOKEN,
      ],
    },
    {
      provide: BulkTasksUseCase,
      useFactory: (
        taskRepo: TaskRepositoryPort,
        taskAudience: TaskAudienceService,
        accessPolicy: AccessPolicy,
        updateTask: UpdateTaskUseCase,
        moveStage: MoveTaskStageUseCase,
        updatePoints: UpdateTaskStoryPointsUseCase,
        updateIssueType: UpdateTaskIssueTypeUseCase,
        updateEpic: UpdateTaskEpicUseCase,
        attachLabel: AttachTaskLabelUseCase,
        detachLabel: DetachTaskLabelUseCase,
        epicRepo: ProjectEpicRepositoryPort,
        versionRepo: ProjectVersionRepositoryPort,
        setFixVersion: SetTaskFixVersionUseCase,
        componentRepo: ProjectComponentRepositoryPort,
        setComponents: SetTaskComponentsUseCase,
      ) =>
        new BulkTasksUseCase(
          taskRepo,
          taskAudience,
          accessPolicy,
          updateTask,
          moveStage,
          updatePoints,
          updateIssueType,
          updateEpic,
          attachLabel,
          detachLabel,
          epicRepo,
          versionRepo,
          setFixVersion,
          componentRepo,
          setComponents,
        ),
      inject: [
        TASK_TOKENS.TaskRepository,
        TaskAudienceService,
        ACCESS_POLICY_TOKEN,
        UpdateTaskUseCase,
        MoveTaskStageUseCase,
        UpdateTaskStoryPointsUseCase,
        UpdateTaskIssueTypeUseCase,
        UpdateTaskEpicUseCase,
        AttachTaskLabelUseCase,
        DetachTaskLabelUseCase,
        TASK_TOKENS.ProjectEpicRepository,
        TASK_TOKENS.ProjectVersionRepository,
        SetTaskFixVersionUseCase,
        TASK_TOKENS.ProjectComponentRepository,
        SetTaskComponentsUseCase,
      ],
    },
    {
      provide: ReopenTaskUseCase,
      useFactory: (
        taskRepo: TaskRepositoryPort,
        createNotif: CreateNotificationUseCase,
        watcherRepo: TaskWatcherRepositoryPort,
        taskAudience: TaskAudienceService,
      ) => new ReopenTaskUseCase(taskRepo, createNotif, watcherRepo, taskAudience),
      inject: [
        TASK_TOKENS.TaskRepository,
        CreateNotificationUseCase,
        TASK_TOKENS.TaskWatcherRepository,
        TaskAudienceService,
      ],
    },
    {
      provide: ConvertQuickTaskUseCase,
      useFactory: (
        taskRepo: TaskRepositoryPort,
        projectScope: ProjectScopePort,
        createNotif: CreateNotificationUseCase,
        epicRepo: ProjectEpicRepositoryPort,
      ) => new ConvertQuickTaskUseCase(taskRepo, projectScope, createNotif, epicRepo),
      inject: [
        TASK_TOKENS.TaskRepository,
        TASK_TOKENS.ProjectScope,
        CreateNotificationUseCase,
        TASK_TOKENS.ProjectEpicRepository,
      ],
    },
    {
      provide: GetTaskWorkLogsUseCase,
      useFactory: (getDetail: GetTaskDetailUseCase, workLogRepo: TaskWorkLogRepositoryPort) =>
        new GetTaskWorkLogsUseCase(getDetail, workLogRepo),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskWorkLogRepository],
    },
    {
      provide: UpdateTaskEstimatesUseCase,
      useFactory: (
        getDetail: GetTaskDetailUseCase,
        repo: TaskRepositoryPort,
        timeSettings: TimeTrackingSettingsPort,
      ) => new UpdateTaskEstimatesUseCase(getDetail, repo, timeSettings),
      inject: [GetTaskDetailUseCase, TASK_TOKENS.TaskRepository, TASK_TOKENS.TimeTrackingSettings],
    },
    {
      provide: ListProjectCustomFieldsUseCase,
      useFactory: (
        repo: CustomFieldRepositoryPort,
        scope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new ListProjectCustomFieldsUseCase(repo, scope, policy),
      inject: [TASK_TOKENS.CustomFieldRepository, TASK_TOKENS.ProjectScope, ACCESS_POLICY_TOKEN],
    },
    {
      provide: CreateProjectCustomFieldUseCase,
      useFactory: (
        repo: CustomFieldRepositoryPort,
        scope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new CreateProjectCustomFieldUseCase(repo, scope, policy),
      inject: [TASK_TOKENS.CustomFieldRepository, TASK_TOKENS.ProjectScope, ACCESS_POLICY_TOKEN],
    },
    {
      provide: UpdateProjectCustomFieldUseCase,
      useFactory: (
        repo: CustomFieldRepositoryPort,
        scope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new UpdateProjectCustomFieldUseCase(repo, scope, policy),
      inject: [TASK_TOKENS.CustomFieldRepository, TASK_TOKENS.ProjectScope, ACCESS_POLICY_TOKEN],
    },
    {
      provide: ReorderProjectCustomFieldsUseCase,
      useFactory: (
        repo: CustomFieldRepositoryPort,
        scope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new ReorderProjectCustomFieldsUseCase(repo, scope, policy),
      inject: [TASK_TOKENS.CustomFieldRepository, TASK_TOKENS.ProjectScope, ACCESS_POLICY_TOKEN],
    },
    {
      provide: DeleteProjectCustomFieldUseCase,
      useFactory: (
        repo: CustomFieldRepositoryPort,
        scope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new DeleteProjectCustomFieldUseCase(repo, scope, policy),
      inject: [TASK_TOKENS.CustomFieldRepository, TASK_TOKENS.ProjectScope, ACCESS_POLICY_TOKEN],
    },
    {
      provide: GetTaskCustomFieldsUseCase,
      useFactory: (
        repo: CustomFieldRepositoryPort,
        getDetail: GetTaskDetailUseCase,
        policy: AccessPolicy,
      ) => new GetTaskCustomFieldsUseCase(repo, getDetail, policy),
      inject: [TASK_TOKENS.CustomFieldRepository, GetTaskDetailUseCase, ACCESS_POLICY_TOKEN],
    },
    {
      provide: SetTaskCustomFieldsUseCase,
      useFactory: (
        repo: CustomFieldRepositoryPort,
        getDetail: GetTaskDetailUseCase,
        scope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new SetTaskCustomFieldsUseCase(repo, getDetail, scope, policy),
      inject: [
        TASK_TOKENS.CustomFieldRepository,
        GetTaskDetailUseCase,
        TASK_TOKENS.ProjectScope,
        ACCESS_POLICY_TOKEN,
      ],
    },
    {
      provide: ListProjectRecurrencesUseCase,
      useFactory: (
        repo: TaskRecurrenceRepositoryPort,
        scope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new ListProjectRecurrencesUseCase(repo, scope, policy),
      inject: [TASK_TOKENS.TaskRecurrenceRepository, TASK_TOKENS.ProjectScope, ACCESS_POLICY_TOKEN],
    },
    {
      provide: GetTaskRecurrenceUseCase,
      useFactory: (
        repo: TaskRecurrenceRepositoryPort,
        getDetail: GetTaskDetailUseCase,
        policy: AccessPolicy,
      ) => new GetTaskRecurrenceUseCase(repo, getDetail, policy),
      inject: [TASK_TOKENS.TaskRecurrenceRepository, GetTaskDetailUseCase, ACCESS_POLICY_TOKEN],
    },
    {
      provide: UpsertTaskRecurrenceUseCase,
      useFactory: (
        repo: TaskRecurrenceRepositoryPort,
        getDetail: GetTaskDetailUseCase,
        scope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new UpsertTaskRecurrenceUseCase(repo, getDetail, scope, policy),
      inject: [
        TASK_TOKENS.TaskRecurrenceRepository,
        GetTaskDetailUseCase,
        TASK_TOKENS.ProjectScope,
        ACCESS_POLICY_TOKEN,
      ],
    },
    {
      provide: UpdateTaskRecurrenceStatusUseCase,
      useFactory: (
        repo: TaskRecurrenceRepositoryPort,
        getDetail: GetTaskDetailUseCase,
        scope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new UpdateTaskRecurrenceStatusUseCase(repo, getDetail, scope, policy),
      inject: [
        TASK_TOKENS.TaskRecurrenceRepository,
        GetTaskDetailUseCase,
        TASK_TOKENS.ProjectScope,
        ACCESS_POLICY_TOKEN,
      ],
    },
    {
      provide: DeleteTaskRecurrenceUseCase,
      useFactory: (
        repo: TaskRecurrenceRepositoryPort,
        getDetail: GetTaskDetailUseCase,
        scope: ProjectScopePort,
        policy: AccessPolicy,
      ) => new DeleteTaskRecurrenceUseCase(repo, getDetail, scope, policy),
      inject: [
        TASK_TOKENS.TaskRecurrenceRepository,
        GetTaskDetailUseCase,
        TASK_TOKENS.ProjectScope,
        ACCESS_POLICY_TOKEN,
      ],
    },
    {
      provide: ProcessTaskRecurrencesUseCase,
      useFactory: (repo: TaskRecurrenceRepositoryPort) =>
        new ProcessTaskRecurrencesUseCase(repo),
      inject: [TASK_TOKENS.TaskRecurrenceRepository],
    },
  ],
  exports: [
    TaskTimerUseCase,
    SearchIssuesUseCase,
    GetTimesheetUseCase,
    TASK_TOKENS.BugWorkRepository,
    TASK_TOKENS.TaskRepository,
    TASK_TOKENS.TaskCommentRepository,
    TASK_TOKENS.TaskLabelRepository,
    TASK_TOKENS.ProjectEpicRepository,
    TASK_TOKENS.TaskWatcherRepository,
    TASK_TOKENS.TaskLinkRepository,
    TASK_TOKENS.TaskWorkLogRepository,
    TASK_TOKENS.TimeTrackingSettings,
    TASK_TOKENS.CustomFieldRepository,
    TASK_TOKENS.TaskMailPort,
    TaskEmailOutboxService,
    AutomationDispatchBridge,
    TASK_TOKENS.AutomationEventQueuePort,
    TASK_TOKENS.AutomationDispatchPort,
    ProcessEmailOutboxUseCase,
    CreateTaskUseCase,
    AddSubTaskUseCase,
    MoveTaskStageUseCase,
    UpdateTaskUseCase,
    CreateTaskCommentUseCase,
    AttachTaskLabelUseCase,
    DetachTaskLabelUseCase,
    SetTaskCustomFieldsUseCase,
    GetTaskDetailUseCase,
    ListProjectLabelsUseCase,
    CreateProjectLabelUseCase,
    UpdateProjectLabelUseCase,
    DeleteProjectLabelUseCase,
    ListProjectEpicsUseCase,
    GetProjectEpicDetailUseCase,
    CreateProjectEpicUseCase,
    UpdateProjectEpicUseCase,
    DeleteProjectEpicUseCase,
  ],
})
export class TasksModule {}
