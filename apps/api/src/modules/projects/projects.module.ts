import { TasksModule } from '../tasks/public-api';
import { ProjectAccessService } from './application/services/project-access.service';
import { ProjectFinancialsService } from './application/services/project-financials.service';
import { Module } from '@nestjs/common';
import { BugWorkController } from './presentation/controllers/bug-work.controller';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import {
  PROJECT_TOKENS,
  ProjectRepositoryPort,
} from './domain/ports/project.repository.port';
import { PrismaProjectRepository } from './infrastructure/repositories/prisma-project.repository';
import { CreateProjectUseCase } from './application/use-cases/create-project.use-case';
import { GetProjectsUseCase } from './application/use-cases/get-projects.use-case';
import { GetProjectDetailUseCase } from './application/use-cases/get-project-detail.use-case';
import { UpdateProjectStatusUseCase } from './application/use-cases/update-project-status.use-case';
import { GetAssignableEmployeesUseCase } from './application/use-cases/get-assignable-employees.use-case';
import { CreateSprintUseCase } from './application/use-cases/create-sprint.use-case';
import { GetProjectBacklogSummaryUseCase } from './application/use-cases/get-project-backlog-summary.use-case';
import { GetProjectSprintsUseCase } from './application/use-cases/get-project-sprints.use-case';
import { UpdateSprintUseCase } from './application/use-cases/update-sprint.use-case';
import { StartSprintUseCase } from './application/use-cases/start-sprint.use-case';
import {
  GetSprintReportUseCase,
  GetVelocityReportUseCase,
} from './application/use-cases/get-sprint-reports.use-case';
import { CreateProjectTaskUseCase } from './application/use-cases/create-project-task.use-case';
import { GetSprintTasksUseCase } from './application/use-cases/get-sprint-tasks.use-case';
import { RankProjectTaskUseCase } from './application/use-cases/rank-project-task.use-case';
import { UpdateProjectUseCase } from './application/use-cases/update-project.use-case';
import { ProjectsController } from './presentation/controllers/projects.controller';
import {
  BOARD_SETTINGS_REPO_TOKEN,
  type BoardSettingsRepositoryPort,
} from './domain/ports/board-settings.repository.port';
import { PrismaBoardSettingsRepository } from './infrastructure/repositories/prisma-board-settings.repository';
import {
  GetBoardSettingsUseCase,
  UpdateBoardSettingsUseCase,
} from './application/use-cases/board-settings.use-cases';
import { BoardSettingsController } from './presentation/controllers/board-settings.controller';

import { EventsService } from '../websockets/events.service';
import { NotificationsModule } from '../notifications/public-api';
import { AttachmentsModule } from '../attachments/public-api';
import { BugAttachmentsController } from './presentation/controllers/bug-attachments.controller';

@Module({
  imports: [PrismaModule, AuthModule, NotificationsModule, TasksModule, AttachmentsModule],
  controllers: [ProjectsController, BoardSettingsController, BugAttachmentsController, BugWorkController],
  providers: [
    ProjectAccessService,
    ProjectFinancialsService,
    {
      provide: PROJECT_TOKENS.ProjectRepository,
      useClass: PrismaProjectRepository,
    },
    {
      provide: CreateProjectUseCase,
      useFactory: (repo: ProjectRepositoryPort) => new CreateProjectUseCase(repo),
      inject: [PROJECT_TOKENS.ProjectRepository],
    },
    {
      provide: GetProjectsUseCase,
      useFactory: (repo: ProjectRepositoryPort) => new GetProjectsUseCase(repo),
      inject: [PROJECT_TOKENS.ProjectRepository],
    },
    {
      provide: GetProjectDetailUseCase,
      useFactory: (repo: ProjectRepositoryPort) => new GetProjectDetailUseCase(repo),
      inject: [PROJECT_TOKENS.ProjectRepository],
    },
    {
      provide: UpdateProjectStatusUseCase,
      useFactory: (repo: ProjectRepositoryPort, eventsService: EventsService) =>
        new UpdateProjectStatusUseCase(repo, eventsService),
      inject: [PROJECT_TOKENS.ProjectRepository, EventsService],
    },
    {
      provide: GetAssignableEmployeesUseCase,
      useFactory: (repo: ProjectRepositoryPort) => new GetAssignableEmployeesUseCase(repo),
      inject: [PROJECT_TOKENS.ProjectRepository],
    },
    {
      provide: CreateSprintUseCase,
      useFactory: (repo: ProjectRepositoryPort) => new CreateSprintUseCase(repo),
      inject: [PROJECT_TOKENS.ProjectRepository],
    },
    {
      provide: GetProjectSprintsUseCase,
      useFactory: (repo: ProjectRepositoryPort) => new GetProjectSprintsUseCase(repo),
      inject: [PROJECT_TOKENS.ProjectRepository],
    },
    {
      provide: GetProjectBacklogSummaryUseCase,
      useFactory: (repo: ProjectRepositoryPort) => new GetProjectBacklogSummaryUseCase(repo),
      inject: [PROJECT_TOKENS.ProjectRepository],
    },
    {
      provide: UpdateSprintUseCase,
      useFactory: (repo: ProjectRepositoryPort) => new UpdateSprintUseCase(repo),
      inject: [PROJECT_TOKENS.ProjectRepository],
    },
    {
      provide: StartSprintUseCase,
      useFactory: (repo: ProjectRepositoryPort) => new StartSprintUseCase(repo),
      inject: [PROJECT_TOKENS.ProjectRepository],
    },
    {
      provide: GetSprintReportUseCase,
      useFactory: (repo: ProjectRepositoryPort) => new GetSprintReportUseCase(repo),
      inject: [PROJECT_TOKENS.ProjectRepository],
    },
    {
      provide: GetVelocityReportUseCase,
      useFactory: (repo: ProjectRepositoryPort) => new GetVelocityReportUseCase(repo),
      inject: [PROJECT_TOKENS.ProjectRepository],
    },
    {
      provide: CreateProjectTaskUseCase,
      useFactory: (repo: ProjectRepositoryPort) => new CreateProjectTaskUseCase(repo),
      inject: [PROJECT_TOKENS.ProjectRepository],
    },
    {
      provide: GetSprintTasksUseCase,
      useFactory: (repo: ProjectRepositoryPort) => new GetSprintTasksUseCase(repo),
      inject: [PROJECT_TOKENS.ProjectRepository],
    },
    {
      provide: RankProjectTaskUseCase,
      useFactory: (repo: ProjectRepositoryPort) => new RankProjectTaskUseCase(repo),
      inject: [PROJECT_TOKENS.ProjectRepository],
    },
    {
      provide: UpdateProjectUseCase,
      useFactory: (repo: ProjectRepositoryPort) => new UpdateProjectUseCase(repo),
      inject: [PROJECT_TOKENS.ProjectRepository],
    },
    {
      provide: BOARD_SETTINGS_REPO_TOKEN,
      useClass: PrismaBoardSettingsRepository,
    },
    {
      provide: GetBoardSettingsUseCase,
      useFactory: (
        repo: BoardSettingsRepositoryPort,
        access: ProjectAccessService,
      ) => new GetBoardSettingsUseCase(repo, access),
      inject: [BOARD_SETTINGS_REPO_TOKEN, ProjectAccessService],
    },
    {
      provide: UpdateBoardSettingsUseCase,
      useFactory: (
        repo: BoardSettingsRepositoryPort,
        access: ProjectAccessService,
      ) => new UpdateBoardSettingsUseCase(repo, access),
      inject: [BOARD_SETTINGS_REPO_TOKEN, ProjectAccessService],
    },
  ],
  exports: [PROJECT_TOKENS.ProjectRepository, GetProjectsUseCase, GetProjectDetailUseCase],
})
export class ProjectsModule { }
