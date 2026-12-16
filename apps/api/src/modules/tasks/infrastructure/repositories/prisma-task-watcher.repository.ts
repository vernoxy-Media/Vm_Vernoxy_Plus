import { Inject, Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { FileStoragePort, STORAGE_TOKENS } from '../../../storage/public-api';
import { TaskWatcherEntity } from '../../domain/entities/task-watcher.entity';
import {
  AddTaskWatcherRepoInput,
  RemoveTaskWatcherRepoInput,
  TaskWatcherCandidate,
  TaskWatcherRepositoryPort,
} from '../../domain/ports/task-watcher.repository.port';

function isUniqueViolation(err: unknown): boolean {
  return (
    typeof err === 'object' &&
    err !== null &&
    (err as { code?: unknown }).code === 'P2002'
  );
}

@Injectable()
export class PrismaTaskWatcherRepository implements TaskWatcherRepositoryPort {
  constructor(
    @Inject(PrismaService)
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(STORAGE_TOKENS.FileStoragePort)
    private readonly fileStorage?: FileStoragePort,
  ) {}

  private signAvatarUrl(key: string | null | undefined): string | null {
    if (!key) return null;
    if (key.startsWith('http')) return key;
    if (this.fileStorage) {
      try {
        return this.fileStorage.getSignedUrlIfExists(key);
      } catch {
        return key;
      }
    }
    return key;
  }

  async listByTaskId(taskId: number): Promise<TaskWatcherEntity[]> {
    const rows = await this.prisma.task_watchers.findMany({
      where: {
        task_id: taskId,
        deleted_at: null,
        employees_task_watchers_employee_idToemployees: {
          deleted_at: null,
          status: 'Active',
        },
      },
      include: {
        employees_task_watchers_employee_idToemployees: {
          select: {
            emp_id: true,
            name: true,
            email: true,
            profile_picture: true,
            roles_employees_role_idToroles: { select: { role_name: true } },
          },
        },
      },
      orderBy: [{ created_at: 'asc' }, { task_watcher_id: 'asc' }],
    });

    return rows.map((r) => {
      const emp = r.employees_task_watchers_employee_idToemployees;
      return {
        task_watcher_id: r.task_watcher_id,
        task_id: r.task_id,
        employee_id: r.employee_id,
        name: emp.name,
        email: emp.email ?? '',
        avatar_url: this.signAvatarUrl(emp.profile_picture),
        role_name: emp.roles_employees_role_idToroles?.role_name ?? null,
        added_by: r.added_by ?? null,
        created_at: r.created_at,
      };
    });
  }

  async listWatcherIds(taskId: number): Promise<number[]> {
    const rows = await this.prisma.task_watchers.findMany({
      where: {
        task_id: taskId,
        deleted_at: null,
        employees_task_watchers_employee_idToemployees: {
          deleted_at: null,
          status: 'Active',
        },
      },
      select: { employee_id: true },
      orderBy: { task_watcher_id: 'asc' },
    });
    return rows.map((r) => r.employee_id);
  }

  async isWatching(taskId: number, employeeId: number): Promise<boolean> {
    const row = await this.prisma.task_watchers.findFirst({
      where: { task_id: taskId, employee_id: employeeId, deleted_at: null },
      select: { task_watcher_id: true },
    });
    return Boolean(row);
  }

  async addWatcher(
    input: AddTaskWatcherRepoInput,
  ): Promise<{ added: boolean; watchers: TaskWatcherEntity[] }> {
    const existing = await this.prisma.task_watchers.findFirst({
      where: {
        task_id: input.taskId,
        employee_id: input.employeeId,
        deleted_at: null,
      },
      select: { task_watcher_id: true },
    });

    if (existing) {
      return { added: false, watchers: await this.listByTaskId(input.taskId) };
    }

    let createdNew = false;
    try {
      await this.prisma.task_watchers.create({
        data: {
          task_id: input.taskId,
          employee_id: input.employeeId,
          added_by: input.addedBy,
          created_by: input.actorEmpId ?? input.addedBy,
        },
      });
      createdNew = true;
    } catch (err) {
      if (!isUniqueViolation(err)) throw err;
    }

    if (createdNew && input.historyNote) {
      await this.prisma.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: input.taskId,
          event: 'watcher_added',
          summary: input.historyNote,
          details: { note: input.historyNote, employee_id: input.employeeId },
          performed_by: input.actorEmpId ?? input.addedBy,
        },
      });
    }

    return {
      added: createdNew,
      watchers: await this.listByTaskId(input.taskId),
    };
  }

  async addWatchersBulk(input: {
    taskId: number;
    employeeIds: number[];
    addedBy: number | null;
  }): Promise<void> {
    const cleanIds = Array.from(
      new Set(input.employeeIds.filter((id) => Number.isInteger(id) && id > 0)),
    );
    if (cleanIds.length === 0) return;

    await this.prisma.$executeRaw`
      INSERT INTO task_watchers (task_id, employee_id, added_by, created_by)
      SELECT ${input.taskId}, e.emp_id, ${input.addedBy}, ${input.addedBy}
      FROM employees e
      WHERE e.emp_id = ANY(${cleanIds}::int[])
        AND e.deleted_at IS NULL
        AND e.status = 'Active'
      ON CONFLICT (task_id, employee_id) WHERE deleted_at IS NULL DO NOTHING;
    `;
  }

  async removeWatcher(
    input: RemoveTaskWatcherRepoInput,
  ): Promise<{ removed: boolean; watchers: TaskWatcherEntity[] }> {
    const existing = await this.prisma.task_watchers.findFirst({
      where: {
        task_id: input.taskId,
        employee_id: input.employeeId,
        deleted_at: null,
      },
      select: { task_watcher_id: true },
    });

    if (!existing) {
      return { removed: false, watchers: await this.listByTaskId(input.taskId) };
    }

    const now = new Date();
    const res = await this.prisma.task_watchers.updateMany({
      where: {
        task_id: input.taskId,
        employee_id: input.employeeId,
        deleted_at: null,
      },
      data: {
        deleted_at: now,
        deleted_by: input.actorEmpId,
        updated_by: input.actorEmpId,
      },
    });

    if (res.count > 0 && input.historyNote) {
      await this.prisma.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: input.taskId,
          event: 'watcher_removed',
          summary: input.historyNote,
          details: { note: input.historyNote, employee_id: input.employeeId },
          performed_by: input.actorEmpId,
        },
      });
    }

    return {
      removed: res.count > 0,
      watchers: await this.listByTaskId(input.taskId),
    };
  }

  async listProjectEligibleWatcherCandidates(
    projectId: number,
  ): Promise<TaskWatcherCandidate[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{
        emp_id: number;
        name: string;
        role_name: string | null;
        profile_picture: string | null;
      }>
    >`
      SELECT DISTINCT e.emp_id, e.name, r.role_name, e.profile_picture
      FROM employees e
      LEFT JOIN roles r ON r.role_id = e.role_id
      WHERE e.status = 'Active'
        AND e.deleted_at IS NULL
        AND (
          r.is_admin = true
          OR e.emp_id IN (
            SELECT pm.employee_id
            FROM project_members pm
            WHERE pm.project_id = ${projectId} AND pm.deleted_at IS NULL
          )
          OR e.emp_id IN (
            SELECT p.project_manager_id
            FROM projects p
            WHERE p.project_id = ${projectId} AND p.deleted_at IS NULL
          )
        )
      ORDER BY e.name ASC;
    `;
    return rows.map((r) => ({
      emp_id: Number(r.emp_id),
      name: r.name,
      role_name: r.role_name ?? null,
      profile_picture: this.signAvatarUrl(r.profile_picture),
    }));
  }

  async isActiveEmployee(empId: number): Promise<boolean> {
    const emp = await this.prisma.employees.findFirst({
      where: { emp_id: empId, status: 'Active', deleted_at: null },
      select: { emp_id: true },
    });
    return Boolean(emp);
  }

  async isEmployeeInProject(projectId: number, empId: number): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<Array<{ ok: boolean }>>`
      SELECT EXISTS (
        SELECT 1
        FROM employees e
        LEFT JOIN roles r ON r.role_id = e.role_id
        WHERE e.emp_id = ${empId}
          AND e.status = 'Active'
          AND e.deleted_at IS NULL
          AND (
            r.is_admin = true
            OR EXISTS (
              SELECT 1 FROM project_members pm
              WHERE pm.project_id = ${projectId} AND pm.employee_id = ${empId} AND pm.deleted_at IS NULL
            )
            OR EXISTS (
              SELECT 1 FROM projects p
              WHERE p.project_id = ${projectId} AND p.project_manager_id = ${empId} AND p.deleted_at IS NULL
            )
          )
      ) AS ok;
    `;
    return Boolean(rows[0]?.ok);
  }

  async getEmployeeName(empId: number): Promise<string | null> {
    const emp = await this.prisma.employees.findFirst({
      where: { emp_id: empId, deleted_at: null },
      select: { name: true },
    });
    return emp?.name ?? null;
  }
}
