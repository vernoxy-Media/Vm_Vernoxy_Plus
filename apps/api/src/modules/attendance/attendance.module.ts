import { Module } from '@nestjs/common';
import { PrismaModule } from '../../core/prisma/prisma.module';
import { AuthModule } from '../auth/auth.module';
import { TasksModule } from '../tasks/public-api';
import { NotificationsModule } from '../notifications/public-api';
import { ATTENDANCE_TOKENS } from './domain/ports/tokens';
import { StorageModule } from '../storage/public-api';
import { PrismaBirthdayRepository } from './infrastructure/repositories/prisma-birthday.repository';
import { PrismaAttendanceRepository } from './infrastructure/repositories/prisma-attendance.repository';
import { PrismaAppSettingsRepository } from './infrastructure/repositories/prisma-app-settings.repository';
import { ReverseGeocoder } from './infrastructure/geocoding/reverse-geocoder';
import { PrismaPunchLocationRepository } from './infrastructure/repositories/prisma-punch-location.repository';
import { PrismaTeamAttendanceRepository } from './infrastructure/repositories/prisma-team-attendance.repository';
import { GetMyTeamUseCase } from './application/use-cases/get-my-team.use-case';
import { AttachmentsModule } from '../attachments/public-api';
import { SystemClock } from './infrastructure/adapters/system-clock.adapter';
import { PunchInUseCase } from './application/use-cases/punch-in.use-case';
import { SetWorkModeUseCase } from './application/use-cases/set-work-mode.use-case';
import { ResumeWorkUseCase } from './application/use-cases/resume-work.use-case';
import { PunchOutUseCase } from './application/use-cases/punch-out.use-case';
import { StartBreakUseCase } from './application/use-cases/start-break.use-case';
import { EndBreakUseCase } from './application/use-cases/end-break.use-case';
import { GetTodayAttendanceUseCase } from './application/use-cases/get-today-attendance.use-case';
import { GetDashboardUseCase } from './application/use-cases/get-dashboard.use-case';
import { GetDayDetailUseCase } from './application/use-cases/get-day-detail.use-case';
import { CreateCorrectionUseCase } from './application/use-cases/create-correction.use-case';
import { ApproveCorrectionUseCase } from './application/use-cases/approve-correction.use-case';
import { RejectCorrectionUseCase } from './application/use-cases/reject-correction.use-case';
import { AdminUpsertDayUseCase } from './application/use-cases/admin-upsert-day.use-case';
import { GetTeamAttendanceUseCase } from './application/use-cases/get-team-attendance.use-case';
import { GetAttendanceReportUseCase } from './application/use-cases/get-attendance-report.use-case';
import { CheckPlaceUseCase } from './application/use-cases/check-place.use-case';
import { PrismaDayPlanRepository } from './infrastructure/repositories/prisma-day-plan.repository';
import { PrismaWorkRequestRepository } from './infrastructure/repositories/prisma-work-request.repository';
import { PrismaAttendanceAdminRepository } from './infrastructure/repositories/prisma-attendance-admin.repository';
import { AttendanceJob } from './infrastructure/jobs/attendance.job';
import { AttendanceRequestsController } from './presentation/attendance-requests.controller';
import { AttendanceAdminController } from './presentation/attendance-admin.controller';
import { AttendanceDeviceController } from './presentation/attendance-device.controller';
import { AttendanceController } from './presentation/attendance.controller';
import { AttendanceAdminGuard } from './presentation/guards/attendance-admin.guard';

@Module({
  imports: [PrismaModule, AuthModule, StorageModule, TasksModule, NotificationsModule, AttachmentsModule],
  controllers: [AttendanceRequestsController, AttendanceAdminController, AttendanceDeviceController, AttendanceController],
  providers: [
    PrismaAttendanceRepository,
    PrismaAppSettingsRepository,
    ReverseGeocoder,
    PrismaPunchLocationRepository,
    PrismaBirthdayRepository,
    {
      provide: ATTENDANCE_TOKENS.BIRTHDAY_REPOSITORY,
      useExisting: PrismaBirthdayRepository,
    },
    SystemClock,
    PrismaTeamAttendanceRepository,
    { provide: ATTENDANCE_TOKENS.TEAM_REPOSITORY, useExisting: PrismaTeamAttendanceRepository },
    {
      provide: GetMyTeamUseCase,
      useFactory: (team: PrismaTeamAttendanceRepository, plans: PrismaDayPlanRepository, requests: PrismaWorkRequestRepository, clock: SystemClock) =>
        new GetMyTeamUseCase(team, plans, requests, clock),
      inject: [PrismaTeamAttendanceRepository, PrismaDayPlanRepository, PrismaWorkRequestRepository, SystemClock],
    },
    AttendanceAdminGuard,
    PrismaDayPlanRepository,
    { provide: ATTENDANCE_TOKENS.DAY_PLANS, useExisting: PrismaDayPlanRepository },
    PrismaWorkRequestRepository,
    { provide: ATTENDANCE_TOKENS.WORK_REQUESTS, useExisting: PrismaWorkRequestRepository },
    PrismaAttendanceAdminRepository,
    { provide: ATTENDANCE_TOKENS.ADMIN, useExisting: PrismaAttendanceAdminRepository },
    AttendanceJob,
    {
      provide: CheckPlaceUseCase,
      useFactory: (requests: PrismaWorkRequestRepository) => new CheckPlaceUseCase(requests),
      inject: [PrismaWorkRequestRepository],
    },
    {
      provide: ATTENDANCE_TOKENS.PUNCH_LOCATION_REPOSITORY,
      useExisting: PrismaPunchLocationRepository,
    },
    {
      provide: ATTENDANCE_TOKENS.ATTENDANCE_REPOSITORY,
      useExisting: PrismaAttendanceRepository,
    },
    {
      provide: ATTENDANCE_TOKENS.APP_SETTINGS_REPOSITORY,
      useExisting: PrismaAppSettingsRepository,
    },
    {
      provide: ATTENDANCE_TOKENS.CLOCK,
      useExisting: SystemClock,
    },
    {
      provide: SetWorkModeUseCase,
      useFactory: (repo: PrismaAttendanceRepository, clock: SystemClock) => new SetWorkModeUseCase(repo, clock),
      inject: [PrismaAttendanceRepository, SystemClock],
    },
    {
      provide: ResumeWorkUseCase,
      useFactory: (repo: PrismaAttendanceRepository, clock: SystemClock) => new ResumeWorkUseCase(repo, clock),
      inject: [PrismaAttendanceRepository, SystemClock],
    },
    {
      provide: PunchInUseCase,
      useFactory: (repo: PrismaAttendanceRepository, clock: SystemClock, plans: PrismaDayPlanRepository) =>
        new PunchInUseCase(repo, clock, plans),
      inject: [PrismaAttendanceRepository, SystemClock, PrismaDayPlanRepository],
    },
    {
      provide: PunchOutUseCase,
      useFactory: (
        repo: PrismaAttendanceRepository,
        clock: SystemClock,
        appSettingsRepo: PrismaAppSettingsRepository,
        plans: PrismaDayPlanRepository,
      ) => new PunchOutUseCase(repo, clock, appSettingsRepo, plans),
      inject: [PrismaAttendanceRepository, SystemClock, PrismaAppSettingsRepository, PrismaDayPlanRepository],
    },
    {
      provide: StartBreakUseCase,
      useFactory: (repo: PrismaAttendanceRepository, clock: SystemClock) =>
        new StartBreakUseCase(repo, clock),
      inject: [PrismaAttendanceRepository, SystemClock],
    },
    {
      provide: EndBreakUseCase,
      useFactory: (repo: PrismaAttendanceRepository, clock: SystemClock) =>
        new EndBreakUseCase(repo, clock),
      inject: [PrismaAttendanceRepository, SystemClock],
    },
    {
      provide: GetTodayAttendanceUseCase,
      useFactory: (repo: PrismaAttendanceRepository, clock: SystemClock, plans: PrismaDayPlanRepository) =>
        new GetTodayAttendanceUseCase(repo, clock, plans),
      inject: [PrismaAttendanceRepository, SystemClock, PrismaDayPlanRepository],
    },
    {
      provide: GetDashboardUseCase,
      useFactory: (
        repo: PrismaAttendanceRepository,
        settings: PrismaAppSettingsRepository,
        clock: SystemClock,
        plans: PrismaDayPlanRepository,
      ) => new GetDashboardUseCase(repo, settings, clock, plans),
      inject: [PrismaAttendanceRepository, PrismaAppSettingsRepository, SystemClock, PrismaDayPlanRepository],
    },
    {
      provide: GetDayDetailUseCase,
      useFactory: (repo: PrismaAttendanceRepository) =>
        new GetDayDetailUseCase(repo),
      inject: [PrismaAttendanceRepository],
    },
    {
      provide: CreateCorrectionUseCase,
      useFactory: (repo: PrismaAttendanceRepository) =>
        new CreateCorrectionUseCase(repo),
      inject: [PrismaAttendanceRepository],
    },
    {
      provide: ApproveCorrectionUseCase,
      useFactory: (repo: PrismaAttendanceRepository) =>
        new ApproveCorrectionUseCase(repo),
      inject: [PrismaAttendanceRepository],
    },
    {
      provide: RejectCorrectionUseCase,
      useFactory: (repo: PrismaAttendanceRepository) =>
        new RejectCorrectionUseCase(repo),
      inject: [PrismaAttendanceRepository],
    },
    {
      provide: AdminUpsertDayUseCase,
      useFactory: (repo: PrismaAttendanceRepository) =>
        new AdminUpsertDayUseCase(repo),
      inject: [PrismaAttendanceRepository],
    },
    {
      provide: GetTeamAttendanceUseCase,
      useFactory: (repo: PrismaAttendanceRepository) =>
        new GetTeamAttendanceUseCase(repo),
      inject: [PrismaAttendanceRepository],
    },
    {
      provide: GetAttendanceReportUseCase,
      useFactory: (repo: PrismaAttendanceRepository) =>
        new GetAttendanceReportUseCase(repo),
      inject: [PrismaAttendanceRepository],
    },
  ],
  exports: [
    GetMyTeamUseCase,
    ATTENDANCE_TOKENS.ATTENDANCE_REPOSITORY,
    ATTENDANCE_TOKENS.APP_SETTINGS_REPOSITORY,
    ATTENDANCE_TOKENS.CLOCK,
    PunchInUseCase,
    ResumeWorkUseCase,
    PunchOutUseCase,
    StartBreakUseCase,
    EndBreakUseCase,
    GetTodayAttendanceUseCase,
    GetDashboardUseCase,
    GetDayDetailUseCase,
  ],
})
export class AttendanceModule {}
