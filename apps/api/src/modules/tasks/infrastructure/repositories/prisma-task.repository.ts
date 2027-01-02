import { Inject, Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { FileStoragePort, STORAGE_TOKENS } from '../../../storage/public-api';
import {
  TaskEntity,
  TaskHistoryEntity,
  TaskSource,
  TaskStage,
} from '../../domain/entities/task.entity';
import { AssigneeValidationError, TaskNotFoundError } from '../../domain/errors/task.errors';
import { ISSUE_CREATE_TX, nextProjectIssueKeyTx } from './project-issue-key.helper';
import { findTaskByAnyKey } from './task-key-lookup.helper';
import { collectAutoWatcherIds } from '../../domain/services/task-watcher-rules';
import { resolveDerivedIssueType } from '../../domain/services/issue-type-rules';
import { generateBalancedRanks, rankBetween } from '../../domain/services/lexorank';
import { recordActiveSprintScopeEventTx } from './sprint-scope-event.helper';
import { minutesAfter, phaseOf, stoppedNote, timerRunner } from '../../domain/services/work-time';
import {
  computeEffectiveRemainingMinutes,
  isTaskOverEstimate,
  MAX_ORIGINAL_ESTIMATE_MINUTES,
} from '../../domain/services/time-tracking-rules';
import { formatAllocatedMinutes } from '../../domain/services/task-rules';
import type { TaskCategoryTotals, TaskWorkLogEntryEntity, WorkLogCategory, WorkLogSource } from '../../domain/entities/task-work-log.entity';
import { recordTimerSessionTx } from './work-log-sync.helper';
import { pauseRunningTimerTx, TIMER_TASK_SELECT, type TimerTaskRow } from './timer-pause.helper';
import {
  AddSubTaskRepoInput,
  CreateTaskRepoInput,
  MoveStageRepoInput,
  TaskBoardCard,
  TaskBoardFilters,
  TaskBoardResult,
  TaskRepositoryPort,
  TaskSummaryResult,
  TrackWorkSessionRepoInput,
  UpdateTaskEstimatesRepoInput,
  UpdateTaskRepoInput,
} from '../../domain/ports/task.repository.port';

import { TASK_TOKENS } from '../../domain/ports/tokens';
import type {
  AutomationDispatchPort,
  AutomationEventQueuePort,
  EnqueueAutomationEventInput,
  TaskAutomationContext,
} from '../../domain/ports/automation-event.port';

/** When false, starting a task or sub-task never pauses the timer of another one; only its owner stops it. */
const AUTO_PAUSE_OTHER_TASKS = false;

@Injectable()
export class PrismaTaskRepository implements TaskRepositoryPort {
  constructor(
    private readonly prisma: PrismaService,
    @Optional()
    @Inject(STORAGE_TOKENS.FileStoragePort)
    private readonly fileStorage?: FileStoragePort,
    @Optional()
    @Inject(TASK_TOKENS.AutomationEventQueuePort)
    private readonly automationQueue?: AutomationEventQueuePort,
    @Optional()
    @Inject(TASK_TOKENS.AutomationDispatchPort)
    private readonly automationDispatch?: AutomationDispatchPort,
  ) {}

  private async enqueueAutomationTx(
    tx: any,
    eventIds: number[],
    input: EnqueueAutomationEventInput,
    ctx?: TaskAutomationContext,
  ): Promise<void> {
    if (!this.automationQueue || !input.projectId) return;
    const id = await this.automationQueue.enqueueTx(tx, {
      ...input,
      sourceRuleId: ctx?.ruleId ?? input.sourceRuleId ?? null,
      chainDepth: ctx ? ctx.chainDepth + 1 : (input.chainDepth ?? 0),
    });
    eventIds.push(id);
  }

  private automationDetails(ctx?: TaskAutomationContext): Record<string, any> {
    if (!ctx) return {};
    return {
      actor_type: 'automation',
      automation_rule_id: ctx.ruleId,
      automation_rule_name: ctx.ruleName,
    };
  }

  async getNextTaskCode(year: number, projectId?: number | null): Promise<string> {
    if (projectId) return nextProjectIssueKeyTx(this.prisma, projectId);
    const rows: any[] = await this.prisma.$queryRawUnsafe(
      `INSERT INTO entity_counters (entity_type, counter_key, last_number)
       VALUES ('TASK', $1, 1)
       ON CONFLICT (entity_type, counter_key)
       DO UPDATE SET last_number = entity_counters.last_number + 1
       RETURNING last_number;`,
      String(year),
    );
    const seq = rows[0]?.last_number ?? 1;
    return `TSK-${year}-${seq.toString().padStart(4, '0')}`;
  }

  async createTask(input: CreateTaskRepoInput): Promise<TaskEntity> {
    const eventIds: number[] = [];
    const createdEntity = await this.prisma.$transaction(async (tx) => {
      const tailRows: Array<{ rank: string | null }> = await tx.$queryRaw`
        SELECT rank FROM tasks
        WHERE deleted_at IS NULL
          AND parent_task_id IS NULL
          AND project_id IS NOT DISTINCT FROM ${input.project_id ?? null}
          AND sprint_id IS NOT DISTINCT FROM ${input.sprint_id ?? null}
          AND rank IS NOT NULL
        ORDER BY rank DESC NULLS LAST, task_id DESC
        LIMIT 1
        FOR UPDATE;
      `;
      const parentRank = rankBetween(tailRows[0]?.rank ?? null, null).rank;

      const created = await tx.tasks.create({
        data: {
          task_code: input.task_code,
          title: input.title,
          description: input.description ?? null,
          priority: input.priority ?? 'medium',
          task_type_id: input.task_type_id ?? null,
          issue_type_id: input.issue_type_id ?? null,
          epic_id: input.epic_id ?? null,
          fix_version_id: input.fix_version_id ?? null,
          rank: parentRank,
          due_date: input.due_date ? new Date(input.due_date) : null,
          start_date: input.start_date ? new Date(input.start_date) : null,
          allocated_minutes: input.allocated_minutes ?? null,
          story_points: input.story_points ?? null,
          created_by: input.created_by,
          source: input.source || 'personal',
          parent_task_id: input.parent_task_id ?? null,
          lead_employee_id: input.lead_employee_id ?? null,
          has_sub_tasks: Boolean(input.has_sub_tasks),
          other_task_type: input.other_task_type ?? null,
          project_id: input.project_id ?? null,
          sprint_id: input.sprint_id ?? null,
          qa_assignee_id: input.qa_assignee_id ?? null,
        },
      });

      await tx.task_assignees.createMany({
        data: input.assignee_ids.map((empId) => ({
          task_id: created.task_id,
          employee_id: empId,
          created_by: input.created_by,
        })),
      });

      if (input.component_ids && input.component_ids.length > 0) {
        await tx.task_components.createMany({
          data: Array.from(new Set(input.component_ids)).map((componentId) => ({
            task_id: created.task_id,
            component_id: componentId,
            created_by: input.created_by,
          })),
        });
      }

      await this.autoWatchTx(
        tx,
        created.task_id,
        collectAutoWatcherIds({
          createdBy: input.created_by,
          assigneeIds: input.assignee_ids,
          leadEmployeeId: input.lead_employee_id,
          qaAssigneeId: input.qa_assignee_id,
        }),
        input.created_by,
      );

      await tx.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: created.task_id,
          event: 'created',
          summary: 'Task created',
          details: { to_stage: 'assigned' },
          performed_by: input.created_by,
        },
      });

      await recordActiveSprintScopeEventTx(tx, {
        sprintId: input.sprint_id ?? null,
        taskId: created.task_id,
        parentTaskId: input.parent_task_id ?? null,
        eventType: 'added',
        newPoints: input.story_points != null ? Number(input.story_points) : null,
        actorEmpId: input.created_by,
      });

      // Automatically place task on assigned employees' calendars
      await this.syncTaskCalendarEvent(
        tx,
        created.task_id,
        created.task_code,
        created.title,
        created.description,
        input.due_date,
        input.allocated_minutes,
        input.assignee_ids,
        input.lead_employee_id,
        input.created_by,
        false,
      );

      // Handle child sub tasks if provided
      if (input.has_sub_tasks && input.sub_tasks && input.sub_tasks.length > 0) {
        const subRanks = generateBalancedRanks(input.sub_tasks.length);
        for (let idx = 0; idx < input.sub_tasks.length; idx++) {
          const st = input.sub_tasks[idx]!;
          // In a project a sub-task takes the project's next issue key (PWA-13), as in Jira.
          const subCode = input.project_id
            ? await nextProjectIssueKeyTx(tx, input.project_id)
            : `${input.task_code}-${String(idx + 1).padStart(2, '0')}`;
          const subTask = await tx.tasks.create({
            data: {
              task_code: subCode,
              title: st.title,
              // A sub task has the same fields as the main task (BFD 2.4); missing ones follow the main task.
              description: st.description ?? null,
              priority: st.priority ?? input.priority ?? 'medium',
              task_type_id: st.task_type_id ?? input.task_type_id ?? null,
              other_task_type: st.task_type_id ? (st.other_task_type ?? null) : (input.other_task_type ?? null),
              allocated_minutes: st.allocated_minutes ?? null,
              story_points: st.story_points ?? null,
              rank: subRanks[idx] ?? null,
              due_date: st.due_date ? new Date(st.due_date) : null,
              start_date: st.start_date ? new Date(st.start_date) : null,
              created_by: input.created_by,
              source: input.source || 'personal',
              parent_task_id: created.task_id,
              project_id: input.project_id ?? null,
              sprint_id: input.sprint_id ?? null,
              qa_assignee_id: input.qa_assignee_id ?? null,
              stage: 'assigned',
            },
          });

          await tx.task_assignees.createMany({
            data: st.assignee_ids.map((empId) => ({
              task_id: subTask.task_id,
              employee_id: empId,
              created_by: input.created_by,
            })),
          });

          await this.autoWatchTx(
            tx,
            subTask.task_id,
            collectAutoWatcherIds({
              createdBy: input.created_by,
              assigneeIds: st.assignee_ids,
              qaAssigneeId: input.qa_assignee_id,
            }),
            input.created_by,
          );

          await tx.activity_logs.create({
            data: {
              entity_type: 'TASK',
              entity_id: subTask.task_id,
              event: 'created',
              summary: `Sub task created under ${input.task_code}`,
              details: { to_stage: 'assigned' },
              performed_by: input.created_by,
            },
          });

          // Place subtask on assigned employees' calendars
          await this.syncTaskCalendarEvent(
            tx,
            subTask.task_id,
            subCode,
            st.title,
            null,
            st.due_date ?? input.due_date,
            st.allocated_minutes,
            st.assignee_ids,
            null,
            input.created_by,
            false,
          );
        }
      }

      if (input.project_id) {
        await this.enqueueAutomationTx(
          tx,
          eventIds,
          {
            projectId: input.project_id,
            taskId: created.task_id,
            triggerType: 'issue_created',
            initiatorEmpId: input.created_by,
          },
          input.automation_context,
        );
      }

      return this.fetchTaskEntity(created.task_id, tx);
    }, ISSUE_CREATE_TX);
    this.automationDispatch?.dispatch(eventIds);
    return createdEntity;
  }

  async addSubTask(parentTaskId: number, input: AddSubTaskRepoInput): Promise<{ parent: TaskEntity; sub_task: TaskEntity }> {
    const eventIds: number[] = [];
    const result = await this.prisma.$transaction(async (tx) => {
      const parent = await tx.tasks.findUnique({ where: { task_id: parentTaskId } });
      if (!parent || parent.deleted_at) throw new TaskNotFoundError(parentTaskId);

      const children = await tx.tasks.findMany({
        where: { parent_task_id: parentTaskId },
        select: { task_code: true, allocated_minutes: true, deleted_at: true },
      });
      const liveMinutes = children.filter((c) => !c.deleted_at).reduce((n, c) => n + (c.allocated_minutes || 0), 0);
      // Next number after every existing sub-task, deleted ones included, so a code is never reused
      const nextNo = children.reduce((max, c) => {
        const m = /-(\d+)$/.exec(c.task_code);
        return m ? Math.max(max, Number(m[1])) : max;
      }, 0) + 1;
      const subCode = parent.project_id
        ? await nextProjectIssueKeyTx(tx, parent.project_id)
        : `${parent.task_code}-${String(nextNo).padStart(2, '0')}`;

      const sub = await tx.tasks.create({
        data: {
          task_code: subCode,
          title: input.title,
          description: input.description ?? null,
          priority: input.priority ?? parent.priority,
          task_type_id: input.task_type_id ?? parent.task_type_id,
          other_task_type: input.task_type_id ? (input.other_task_type ?? null) : parent.other_task_type,
          allocated_minutes: input.allocated_minutes ?? null,
          story_points: input.story_points ?? null,
          due_date: input.due_date ? new Date(input.due_date) : null,
          start_date: input.start_date ? new Date(input.start_date) : null,
          created_by: input.actor_emp_id,
          source: parent.source,
          parent_task_id: parentTaskId,
          project_id: parent.project_id,
          sprint_id: parent.sprint_id,
          qa_assignee_id: parent.qa_assignee_id ?? null,
          stage: 'assigned',
        },
      });

      await tx.task_assignees.createMany({
        data: input.assignee_ids.map((empId) => ({ task_id: sub.task_id, employee_id: empId, created_by: input.actor_emp_id })),
      });
      await this.autoWatchTx(
        tx,
        sub.task_id,
        collectAutoWatcherIds({
          createdBy: input.actor_emp_id,
          assigneeIds: input.assignee_ids,
          qaAssigneeId: parent.qa_assignee_id,
        }),
        input.actor_emp_id,
      );
      await tx.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: sub.task_id,
          event: 'created',
          summary: `Sub task created under ${parent.task_code}`,
          details: { to_stage: 'assigned' },
          performed_by: input.actor_emp_id,
        },
      });
      await this.syncTaskCalendarEvent(
        tx, sub.task_id, subCode, input.title, null, input.due_date ?? parent.due_date, input.allocated_minutes, input.assignee_ids, null, input.actor_emp_id, false,
      );

      // The parent is now a container for its sub-tasks
      const parentAssignees = await tx.task_assignees.findMany({
        where: { task_id: parentTaskId, deleted_at: null },
        select: { employee_id: true },
      });
      const have = new Set(parentAssignees.map((a) => a.employee_id));
      const missing = input.assignee_ids.filter((id) => !have.has(id));
      if (missing.length) {
        await tx.task_assignees.createMany({
          data: missing.map((empId) => ({ task_id: parentTaskId, employee_id: empId, created_by: input.actor_emp_id })),
        });
      }
      const parentTeam = [...have, ...missing];
      const lead = parent.lead_employee_id ?? parentAssignees[0]?.employee_id ?? input.assignee_ids[0] ?? null;
      await this.autoWatchTx(
        tx,
        parentTaskId,
        collectAutoWatcherIds({
          assigneeIds: missing,
          leadEmployeeId: lead,
        }),
        input.actor_emp_id,
      );
      const total = liveMinutes + (input.allocated_minutes ?? 0);

      await tx.tasks.update({
        where: { task_id: parentTaskId },
        data: {
          has_sub_tasks: true,
          allocated_minutes: total,
          lead_employee_id: lead,
          // New work was added, so anything waiting for review is open again
          ...(parent.stage === 'requested' ? { stage: 'in_progress', requested_at: null } : {}),
          updated_at: new Date(),
          updated_by: input.actor_emp_id,
        },
      });
      await tx.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: parentTaskId,
          event: 'edited',
          summary: `Sub task ${subCode} added`,
          details: { note: `Sub task ${subCode} added; estimate is now ${total} minutes` },
          performed_by: input.actor_emp_id,
        },
      });
      await this.syncTaskCalendarEvent(
        tx, parentTaskId, parent.task_code, parent.title, parent.description, parent.due_date, total, parentTeam, lead, input.actor_emp_id, false,
      );

      if (parent.project_id) {
        await this.enqueueAutomationTx(
          tx,
          eventIds,
          {
            projectId: parent.project_id,
            taskId: sub.task_id,
            triggerType: 'issue_created',
            initiatorEmpId: input.actor_emp_id,
          },
          input.automation_context,
        );
      }

      return { parent: await this.fetchTaskEntity(parentTaskId, tx), sub_task: await this.fetchTaskEntity(sub.task_id, tx) };
    }, ISSUE_CREATE_TX);
    this.automationDispatch?.dispatch(eventIds);
    return result;
  }

  async getTaskProjectManagerId(taskId: number): Promise<number | null> {
    const rows: any[] = await this.prisma.$queryRaw`
      SELECT p.project_manager_id
      FROM tasks t
      LEFT JOIN tasks pt ON pt.task_id = t.parent_task_id
      JOIN projects p ON p.project_id = COALESCE(t.project_id, pt.project_id)
      WHERE t.task_id = ${taskId} AND p.deleted_at IS NULL
      LIMIT 1;
    `;
    return rows[0]?.project_manager_id ?? null;
  }

  async getTaskTypeCode(taskTypeId: number): Promise<string | null> {
    const rows: any[] = await this.prisma.$queryRaw`
      SELECT code FROM master_lookup
      WHERE lookup_id = ${taskTypeId} AND lookup_type = 'task_type' AND is_active = true AND deleted_at IS NULL;
    `;
    return rows[0]?.code ?? null;
  }

  async getIssueTypeOption(
    issueTypeId: number,
  ): Promise<{ lookup_id: number; code: string; label: string } | null> {
    const rows: any[] = await this.prisma.$queryRaw`
      SELECT lookup_id, code, label FROM master_lookup
      WHERE lookup_id = ${issueTypeId} AND lookup_type = 'issue_type' AND is_active = true AND deleted_at IS NULL;
    `;
    return rows[0] ?? null;
  }

  /** BFD Project 3.4: Break or Clock-out pauses the actor's running tasks; stays In Progress / In QA with timer stopped. */
  async pauseRunningTasks(empId: number, reason: string): Promise<number[]> {
    const now = new Date();
    const running = await this.prisma.tasks.findMany({
      where: {
        deleted_at: null,
        stage: { not: 'completed' }, // a completed task is locked by the DB and cannot be updated
        is_timer_running: true,
        OR: [
          { timer_started_by: empId },
          {
            timer_started_by: null,
            OR: [
              { task_assignees: { some: { employee_id: empId, deleted_at: null } } },
              { stage: 'in_qa', qa_assignee_id: empId },
            ],
          },
        ],
      },
      select: {
        task_id: true,
        stage: true,
        qa_assignee_id: true,
        lead_employee_id: true,
        timer_started_at: true,
        timer_started_by: true,
        work_logs: true,
        issue_type_lookup: { select: { code: true } },
        task_assignees: { where: { deleted_at: null }, select: { employee_id: true } },
      },
    });
    const pausedIds: number[] = [];
    for (const t of running) {
      const fallbackRunner = timerRunner(t.work_logs);
      const runnerId = t.timer_started_by ?? fallbackRunner?.id ?? null;
      if (runnerId !== null && runnerId !== empId) continue;

      const elapsed = t.timer_started_at
        ? Math.max(0, Math.floor((now.getTime() - new Date(t.timer_started_at).getTime()) / 1000))
        : 0;

      await this.prisma.$transaction(async (tx) => {
        const res = await recordTimerSessionTx(tx, {
          taskId: t.task_id,
          actorEmpId: empId,
          startedByEmpId: runnerId ?? empId,
          stage: t.stage,
          qaAssigneeId: t.qa_assignee_id ?? null,
          assigneeIds: t.task_assignees.map((a) => a.employee_id),
          leadEmployeeId: t.lead_employee_id ?? null,
          issueTypeCode: t.issue_type_lookup?.code ?? null,
          startedAt: t.timer_started_at,
          endedAt: now,
          elapsedSeconds: elapsed,
          note: reason,
        });
        await tx.tasks.update({
          where: { task_id: t.task_id },
          data: {
            actual_minutes: res.newActualMinutes,
            is_timer_running: false,
            timer_started_at: null,
            timer_started_by: null,
            updated_by: empId,
            updated_at: now,
          },
        });
      });
      pausedIds.push(t.task_id);
    }
    return pausedIds;
  }

  async findById(taskId: number): Promise<TaskEntity | null> {
    return this.fetchTaskEntity(taskId, this.prisma);
  }

  async findByCode(taskCode: string): Promise<TaskEntity | null> {
    const resolved = await findTaskByAnyKey(this.prisma, taskCode);
    if (!resolved) return null;
    return this.fetchTaskEntity(resolved.task_id, this.prisma);
  }

  async resolveIssueKey(
    key: string,
  ): Promise<{ task_id: number; project_id: number | null; task_code: string } | null> {
    return findTaskByAnyKey(this.prisma, key);
  }

  async updateTask(taskId: number, input: UpdateTaskRepoInput): Promise<TaskEntity> {
    const eventIds: number[] = [];
    const result = await this.prisma.$transaction(async (tx) => {
      const prev = await tx.tasks.findUnique({
        where: { task_id: taskId },
        select: {
          project_id: true,
          priority: true,
          issue_type_id: true,
          parent_task_id: true,
          sprint_id: true,
          story_points: true,
          allocated_minutes: true,
          actual_minutes: true,
          overrun_notified_at: true,
        },
      });
      const data: any = {
        updated_by: input.updated_by,
        updated_at: new Date(),
      };
      if (input.title !== undefined) data.title = input.title;
      if (input.description !== undefined) data.description = input.description;
      if (input.priority !== undefined) data.priority = input.priority;
      if (input.task_type_id !== undefined) data.task_type_id = input.task_type_id;
      if (input.issue_type_id !== undefined) data.issue_type_id = input.issue_type_id;
      if (input.epic_id !== undefined) data.epic_id = input.epic_id;
      if (input.fix_version_id !== undefined) data.fix_version_id = input.fix_version_id;
      if (input.due_date !== undefined) {
        data.due_date = input.due_date ? new Date(input.due_date) : null;
      }
      if (input.start_date !== undefined) {
        data.start_date = input.start_date ? new Date(input.start_date) : null;
      }
      if (input.allocated_minutes !== undefined) {
        data.allocated_minutes = input.allocated_minutes;
        if (
          prev &&
          prev.overrun_notified_at != null &&
          !isTaskOverEstimate({
            allocated_minutes: input.allocated_minutes,
            actual_minutes: prev.actual_minutes ?? 0,
          })
        ) {
          data.overrun_notified_at = null;
        }
      }
      if (input.lead_employee_id !== undefined) data.lead_employee_id = input.lead_employee_id;
      if (input.other_task_type !== undefined) data.other_task_type = input.other_task_type;
      if (input.qa_assignee_id !== undefined) data.qa_assignee_id = input.qa_assignee_id;
      if (input.story_points !== undefined) data.story_points = input.story_points;

      await tx.tasks.update({
        where: { task_id: taskId },
        data,
      });

      if (input.story_points !== undefined && prev && prev.parent_task_id == null && prev.sprint_id != null) {
        const oldPts = prev.story_points != null ? Number(prev.story_points) : null;
        const newPts = input.story_points != null ? Number(input.story_points) : null;
        if (oldPts !== newPts) {
          await recordActiveSprintScopeEventTx(tx, {
            sprintId: prev.sprint_id,
            taskId,
            parentTaskId: null,
            eventType: 'points_changed',
            oldPoints: oldPts,
            newPoints: newPts,
            actorEmpId: input.updated_by,
          });
        }
      }

      if (input.assignee_ids !== undefined) {
        const currentAssignees = await tx.task_assignees.findMany({
          where: { task_id: taskId, deleted_at: null },
        });
        const currentIds = currentAssignees.map((a: any) => a.employee_id);
        const newIds = input.assignee_ids;

        const toRemove = currentIds.filter((id: number) => !newIds.includes(id));
        const toAdd = newIds.filter((id: number) => !currentIds.includes(id));

        if (toRemove.length > 0) {
          await tx.task_assignees.updateMany({
            where: {
              task_id: taskId,
              employee_id: { in: toRemove },
              deleted_at: null,
            },
            data: {
              deleted_at: new Date(),
              deleted_by: input.updated_by,
            },
          });
        }

        if (toAdd.length > 0) {
          await tx.task_assignees.createMany({
            data: toAdd.map((empId) => ({
              task_id: taskId,
              employee_id: empId,
              created_by: input.updated_by,
            })),
          });
        }

        await this.autoWatchTx(
          tx,
          taskId,
          collectAutoWatcherIds({
            assigneeIds: toAdd,
            leadEmployeeId: input.lead_employee_id,
            qaAssigneeId: input.qa_assignee_id,
          }),
          input.updated_by,
        );
      } else if (input.lead_employee_id !== undefined || input.qa_assignee_id !== undefined) {
        await this.autoWatchTx(
          tx,
          taskId,
          collectAutoWatcherIds({
            leadEmployeeId: input.lead_employee_id,
            qaAssigneeId: input.qa_assignee_id,
          }),
          input.updated_by,
        );
      }

      let componentHistoryNote: string | null = null;
      if (input.component_ids !== undefined) {
        const existingLinks = await tx.task_components.findMany({
          where: {
            task_id: taskId,
            deleted_at: null,
            project_components: { deleted_at: null },
          },
          include: { project_components: { select: { component_id: true, name: true } } },
        });
        const prevSet = new Set(existingLinks.map((l: any) => l.component_id));
        const nextSet = new Set(input.component_ids);
        const toRemove = Array.from(prevSet).filter((id) => !nextSet.has(id));
        const toAdd = Array.from(nextSet).filter((id) => !prevSet.has(id));
        if (toRemove.length > 0) {
          await tx.task_components.updateMany({
            where: { task_id: taskId, component_id: { in: toRemove }, deleted_at: null },
            data: { deleted_at: new Date(), deleted_by: input.updated_by },
          });
        }
        if (toAdd.length > 0) {
          await tx.task_components.createMany({
            data: toAdd.map((componentId) => ({
              task_id: taskId,
              component_id: componentId,
              created_by: input.updated_by,
            })),
          });
        }
        if (toRemove.length > 0 || toAdd.length > 0) {
          const nextLinks = await tx.task_components.findMany({
            where: { task_id: taskId, deleted_at: null, project_components: { deleted_at: null } },
            include: { project_components: { select: { name: true } } },
            orderBy: { project_components: { name: 'asc' } },
          });
          const names = nextLinks.map((l: any) => l.project_components.name).join(', ');
          componentHistoryNote = names ? `Components set to ${names}` : 'Components cleared';
        }
      }

      const hasOtherChanges =
        input.title !== undefined ||
        input.description !== undefined ||
        input.priority !== undefined ||
        input.task_type_id !== undefined ||
        input.due_date !== undefined ||
        input.start_date !== undefined ||
        input.allocated_minutes !== undefined ||
        input.lead_employee_id !== undefined ||
        input.other_task_type !== undefined ||
        input.qa_assignee_id !== undefined ||
        input.assignee_ids !== undefined ||
        componentHistoryNote !== null;

      if (hasOtherChanges || (!input.story_points_history_note && !input.issue_type_history_note && !input.epic_history_note && !input.fix_version_history_note)) {
        await tx.activity_logs.create({
          data: {
            entity_type: 'TASK',
            entity_id: taskId,
            event: 'edited',
            summary: componentHistoryNote || 'Task details updated',
            details: { note: componentHistoryNote || 'Task details updated', ...this.automationDetails(input.automation_context) },
            performed_by: input.updated_by,
          },
        });
      }

      if (input.story_points_history_note) {
        await tx.activity_logs.create({
          data: {
            entity_type: 'TASK',
            entity_id: taskId,
            event: 'edited',
            summary: input.story_points_history_note,
            details: { note: input.story_points_history_note },
            performed_by: input.updated_by,
          },
        });
      }

      if (input.issue_type_history_note) {
        await tx.activity_logs.create({
          data: {
            entity_type: 'TASK',
            entity_id: taskId,
            event: 'edited',
            summary: input.issue_type_history_note,
            details: { note: input.issue_type_history_note },
            performed_by: input.updated_by,
          },
        });
      }

      if (input.epic_history_note) {
        await tx.activity_logs.create({
          data: {
            entity_type: 'TASK',
            entity_id: taskId,
            event: 'edited',
            summary: input.epic_history_note,
            details: { note: input.epic_history_note },
            performed_by: input.updated_by,
          },
        });
      }

      if (input.fix_version_history_note) {
        await tx.activity_logs.create({
          data: {
            entity_type: 'TASK',
            entity_id: taskId,
            event: 'edited',
            summary: input.fix_version_history_note,
            details: { note: input.fix_version_history_note },
            performed_by: input.updated_by,
          },
        });
      }

      // Keep calendar event in sync with updated task details & assignees
      const updatedTask = await tx.tasks.findUnique({
        where: { task_id: taskId },
        select: {
          task_id: true,
          task_code: true,
          title: true,
          description: true,
          due_date: true,
          allocated_minutes: true,
          lead_employee_id: true,
          stage: true,
        },
      });

      if (updatedTask) {
        const currentAssignees = await tx.task_assignees.findMany({
          where: { task_id: taskId, deleted_at: null },
          select: { employee_id: true },
        });
        const currentAssigneeIds = currentAssignees.map((a: any) => a.employee_id);

        if (prev?.project_id) {
          const changedFields: string[] = [];
          if (input.assignee_ids !== undefined) changedFields.push('assignee');
          if (input.priority !== undefined && input.priority !== prev.priority) changedFields.push('priority');
          if (input.due_date !== undefined) changedFields.push('due_date');
          if (input.story_points !== undefined) changedFields.push('story_points');
          if (input.issue_type_id !== undefined && input.issue_type_id !== prev.issue_type_id) changedFields.push('issue_type');
          for (const fk of changedFields) {
            await this.enqueueAutomationTx(
              tx,
              eventIds,
              {
                projectId: prev.project_id,
                taskId,
                triggerType: 'field_changed',
                initiatorEmpId: input.updated_by,
                payload: { fieldKey: fk },
              },
              input.automation_context,
            );
          }
        }

        await this.syncTaskCalendarEvent(
          tx,
          taskId,
          updatedTask.task_code,
          updatedTask.title,
          updatedTask.description,
          updatedTask.due_date,
          updatedTask.allocated_minutes,
          currentAssigneeIds,
          updatedTask.lead_employee_id,
          input.updated_by,
          updatedTask.stage === 'completed',
        );

        if (
          prev?.parent_task_id != null &&
          input.allocated_minutes !== undefined &&
          prev.allocated_minutes !== input.allocated_minutes
        ) {
          await this.syncParentAllocatedEstimateTx(
            tx,
            prev.parent_task_id,
            updatedTask.task_code,
            input.updated_by,
          );
        }
      }

      return this.fetchTaskEntity(taskId, tx);
    });
    this.automationDispatch?.dispatch(eventIds);
    return result;
  }

  private async syncParentAllocatedEstimateTx(
    tx: any,
    parentTaskId: number,
    subTaskCode: string,
    actorEmpId: number,
  ): Promise<boolean> {
    const parent = await tx.tasks.findFirst({
      where: { task_id: parentTaskId, deleted_at: null },
      select: {
        task_id: true,
        task_code: true,
        title: true,
        description: true,
        due_date: true,
        allocated_minutes: true,
        actual_minutes: true,
        overrun_notified_at: true,
        lead_employee_id: true,
        stage: true,
      },
    });
    if (!parent) return false;

    const children = await tx.tasks.findMany({
      where: { parent_task_id: parentTaskId, deleted_at: null },
      select: { allocated_minutes: true, actual_minutes: true },
    });
    const sumAllocated = children.reduce((sum: number, c: any) => sum + (c.allocated_minutes ?? 0), 0);
    const nextParentAllocated = sumAllocated > 0 ? sumAllocated : null;
    if (nextParentAllocated !== null && nextParentAllocated > MAX_ORIGINAL_ESTIMATE_MINUTES) {
      throw new AssigneeValidationError(
        `Combined sub-task estimates (${nextParentAllocated}m) cannot exceed ${MAX_ORIGINAL_ESTIMATE_MINUTES} minutes.`,
      );
    }

    if (parent.allocated_minutes === nextParentAllocated) {
      return false;
    }

    const rolledActual =
      (parent.actual_minutes ?? 0) +
      children.reduce((sum: number, c: any) => sum + (c.actual_minutes ?? 0), 0);
    const updateData: any = {
      allocated_minutes: nextParentAllocated,
      updated_by: actorEmpId,
      updated_at: new Date(),
    };
    if (
      parent.overrun_notified_at != null &&
      !isTaskOverEstimate({ allocated_minutes: nextParentAllocated, actual_minutes: rolledActual })
    ) {
      updateData.overrun_notified_at = null;
    }

    await tx.tasks.update({
      where: { task_id: parentTaskId },
      data: updateData,
    });

    const prevLabel = parent.allocated_minutes != null ? formatAllocatedMinutes(parent.allocated_minutes) : 'None';
    const nextLabel = nextParentAllocated != null ? formatAllocatedMinutes(nextParentAllocated) : 'None';
    const summary = `Original estimate updated from ${prevLabel} to ${nextLabel} (from sub-task ${subTaskCode})`;
    await tx.activity_logs.create({
      data: {
        entity_type: 'TASK',
        entity_id: parentTaskId,
        event: 'edited',
        summary,
        details: {
          note: summary,
          old_allocated_minutes: parent.allocated_minutes,
          new_allocated_minutes: nextParentAllocated,
          triggered_by_sub_task_code: subTaskCode,
        },
        performed_by: actorEmpId,
      },
    });

    const parentAssignees = await tx.task_assignees.findMany({
      where: { task_id: parentTaskId, deleted_at: null },
      select: { employee_id: true },
    });
    await this.syncTaskCalendarEvent(
      tx,
      parentTaskId,
      parent.task_code,
      parent.title,
      parent.description,
      parent.due_date,
      nextParentAllocated,
      parentAssignees.map((a: any) => a.employee_id),
      parent.lead_employee_id,
      actorEmpId,
      parent.stage === 'completed',
    );
    return true;
  }

  async updateTaskEstimates(
    taskId: number,
    input: UpdateTaskEstimatesRepoInput,
  ): Promise<{ task: TaskEntity; updatedParent: TaskEntity | null }> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.tasks.findFirst({
        where: { task_id: taskId, deleted_at: null },
        select: {
          task_id: true,
          task_code: true,
          title: true,
          description: true,
          due_date: true,
          lead_employee_id: true,
          stage: true,
          parent_task_id: true,
          allocated_minutes: true,
          remaining_estimate_minutes: true,
          qa_estimate_minutes: true,
          actual_minutes: true,
          overrun_notified_at: true,
        },
      });
      if (!existing) throw new TaskNotFoundError(taskId);

      const data: any = {
        updated_by: input.actor_emp_id,
        updated_at: new Date(),
      };
      if (input.allocated_minutes !== undefined) data.allocated_minutes = input.allocated_minutes;
      if (input.remaining_estimate_minutes !== undefined) {
        data.remaining_estimate_minutes = input.remaining_estimate_minutes;
      }
      if (input.qa_estimate_minutes !== undefined) data.qa_estimate_minutes = input.qa_estimate_minutes;
      if (input.overrun_notified_at !== undefined) data.overrun_notified_at = input.overrun_notified_at;

      await tx.tasks.update({
        where: { task_id: taskId },
        data,
      });

      for (const note of input.history_notes) {
        await tx.activity_logs.create({
          data: {
            entity_type: 'TASK',
            entity_id: taskId,
            event: 'edited',
            summary: note,
            details: { note },
            performed_by: input.actor_emp_id,
          },
        });
      }

      if (input.allocated_minutes !== undefined && existing.allocated_minutes !== input.allocated_minutes) {
        const assignees = await tx.task_assignees.findMany({
          where: { task_id: taskId, deleted_at: null },
          select: { employee_id: true },
        });
        await this.syncTaskCalendarEvent(
          tx,
          taskId,
          existing.task_code,
          existing.title,
          existing.description,
          existing.due_date,
          input.allocated_minutes,
          assignees.map((a: any) => a.employee_id),
          existing.lead_employee_id,
          input.actor_emp_id,
          existing.stage === 'completed',
        );
      }

      let updatedParent: TaskEntity | null = null;
      if (
        existing.parent_task_id != null &&
        input.allocated_minutes !== undefined &&
        existing.allocated_minutes !== input.allocated_minutes
      ) {
        const parentChanged = await this.syncParentAllocatedEstimateTx(
          tx,
          existing.parent_task_id,
          existing.task_code,
          input.actor_emp_id,
        );
        if (parentChanged) {
          updatedParent = await this.fetchTaskEntity(existing.parent_task_id, tx);
        }
      }

      return {
        task: await this.fetchTaskEntity(taskId, tx),
        updatedParent,
      };
    });
  }

  async moveStage(taskId: number, input: MoveStageRepoInput): Promise<TaskEntity> {
    const eventIds: number[] = [];
    const result = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.tasks.findUnique({
        where: { task_id: taskId },
        select: {
          stage: true,
          project_id: true,
          parent_task_id: true,
          sprint_id: true,
          task_code: true,
          qa_assignee_id: true,
          lead_employee_id: true,
          is_timer_running: true,
          timer_started_at: true,
          timer_started_by: true,
          actual_minutes: true,
          work_logs: true,
          issue_type_lookup: { select: { code: true } },
          task_assignees: { where: { deleted_at: null }, select: { employee_id: true } },
        },
      });
      if (!existing) throw new Error(`Task #${taskId} not found`);

      const fromStage = existing.stage as TaskStage;
      const toStage = input.target_stage;

      let eventType: any = 'stage_changed';
      if (toStage === 'hold') {
        eventType = 'hold';
      } else if (toStage === 'requested') {
        eventType = 'requested';
      } else if (fromStage === 'requested' && toStage === 'in_progress') {
        eventType = input.note ? 'rejected' : 'withdrawn';
      } else if (toStage === 'completed') {
        eventType = 'approved';
      } else if (fromStage === 'in_qa' && toStage === 'in_progress') {
        eventType = 'rejected'; // QA failed it: back to the developer, with the tester's note
      }

      const updateData: any = {
        stage: toStage,
        updated_by: input.actor_emp_id,
        updated_at: new Date(),
      };

      // A running timer is only stopped by its owner (Pause / Finish / Hold), never because another task or
      // sub-task was started. Set to true to bring back the old "one running task at a time" rule.
      if (AUTO_PAUSE_OTHER_TASKS && toStage === 'in_progress') {
        const now = new Date();
        const otherRunningTasks = await tx.tasks.findMany({
          where: {
            task_id: { not: taskId },
            deleted_at: null,
            stage: { not: 'completed' }, // a completed task is locked by the DB and cannot be updated
            is_timer_running: true,
            task_assignees: {
              some: { employee_id: input.actor_emp_id, deleted_at: null },
            },
          },
          select: {
            task_id: true,
            timer_started_at: true,
            actual_minutes: true,
            work_logs: true,
          },
        });

        for (const other of otherRunningTasks) {
          let elapsedSeconds = 0;
          if (other.timer_started_at) {
            elapsedSeconds = Math.max(
              0,
              Math.floor((now.getTime() - new Date(other.timer_started_at).getTime()) / 1000),
            );
          }
          const addMins = elapsedSeconds > 0 ? Math.max(1, Math.round(elapsedSeconds / 60)) : 0;
          const otherLogs = Array.isArray(other.work_logs) ? [...other.work_logs] : [];
          otherLogs.push({
            log_id: `log_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
            employee_id: input.actor_emp_id,
            employee_name: 'Employee',
            action: 'pause',
            timestamp: now.toISOString(),
            duration_seconds: elapsedSeconds,
            note: 'Automatically paused because another task was moved to In Progress (Section 3.4)',
          });

          await tx.tasks.update({
            where: { task_id: other.task_id },
            data: {
              actual_minutes: (other.actual_minutes || 0) + addMins,
              is_timer_running: false,
              timer_started_at: null,
              work_logs: otherLogs,
              updated_by: input.actor_emp_id,
              updated_at: now,
            },
          });
        }
      }

      // A task that leaves In Progress (hold, QA, review, approved) must stop its own running timer,
      // otherwise time keeps counting on finished work.
      // A tester's running QA timer also stops when QA fails the task, so it never turns into development time.
      if ((toStage !== 'in_progress' || fromStage === 'in_qa') && existing.is_timer_running) {
        const stopNow = new Date();
        const elapsed = existing.timer_started_at
          ? Math.max(0, Math.floor((stopNow.getTime() - new Date(existing.timer_started_at).getTime()) / 1000))
          : 0;
        const fallbackRunner = timerRunner(existing.work_logs);
        const startedByEmpId = existing.timer_started_by ?? fallbackRunner?.id ?? input.actor_emp_id;
        const res = await recordTimerSessionTx(tx, {
          taskId,
          actorEmpId: input.actor_emp_id,
          startedByEmpId,
          stage: fromStage,
          qaAssigneeId: existing.qa_assignee_id ?? null,
          assigneeIds: existing.task_assignees.map((a) => a.employee_id),
          leadEmployeeId: existing.lead_employee_id ?? null,
          issueTypeCode: existing.issue_type_lookup?.code ?? null,
          startedAt: existing.timer_started_at,
          endedAt: stopNow,
          elapsedSeconds: elapsed,
          note: `Timer stopped automatically: task moved to ${toStage}`,
        });
        updateData.actual_minutes = res.newActualMinutes;
        updateData.is_timer_running = false;
        updateData.timer_started_at = null;
        updateData.timer_started_by = null;
      }

      if (toStage === 'hold') {
        updateData.hold_reason = input.hold_reason || input.note || null;
      }

      if (toStage === 'requested') {
        updateData.requested_at = new Date();
      } else if (toStage === 'completed') {
        updateData.completed_at = new Date();
        updateData.completed_by = input.actor_emp_id;
        if (input.self_approved) {
          updateData.self_approved = true;
        }
      }

      if (input.note && toStage !== 'hold') {
        updateData.review_note = input.note;
      } else if ((toStage === 'in_qa' || toStage === 'requested') && fromStage === 'in_progress') {
        // A fresh submission: the old rework note no longer applies
        updateData.review_note = null;
      }

      await tx.tasks.update({
        where: { task_id: taskId },
        data: updateData,
      });

      if (existing.parent_task_id == null && existing.sprint_id != null) {
        if (toStage === 'completed' && fromStage !== 'completed') {
          await recordActiveSprintScopeEventTx(tx, {
            sprintId: existing.sprint_id,
            taskId,
            parentTaskId: null,
            eventType: 'completed',
            actorEmpId: input.actor_emp_id,
          });
        } else if (fromStage === 'completed' && toStage !== 'completed') {
          await recordActiveSprintScopeEventTx(tx, {
            sprintId: existing.sprint_id,
            taskId,
            parentTaskId: null,
            eventType: 'reopened',
            actorEmpId: input.actor_emp_id,
          });
        }
      }

      await tx.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: taskId,
          event: eventType,
          summary: input.hold_reason || input.note || `Stage changed to ${toStage}`,
          details: {
            from_stage: fromStage,
            to_stage: toStage,
            note: input.hold_reason || input.note || null,
            ...this.automationDetails(input.automation_context),
          },
          performed_by: input.actor_emp_id,
        },
      });

      // Update calendar event completion status
      await tx.calendar_events.updateMany({
        where: { task_id: taskId, deleted_at: null },
        data: {
          status: toStage === 'completed' ? 'completed' : 'scheduled',
          updated_by: input.actor_emp_id,
          updated_at: new Date(),
        },
      });

      // Section 3.6: Sub-task stage sync with parent task
      if (existing.parent_task_id) {
        const parent = await tx.tasks.findUnique({
          where: { task_id: existing.parent_task_id },
          select: { task_id: true, stage: true, task_code: true, qa_assignee_id: true, sprint_id: true },
        });

        if (parent && parent.stage !== 'completed') {
          // 1. If subtask is completed, check if all siblings are completed -> auto approve parent
          if (toStage === 'completed') {
            const siblings: any[] = await tx.tasks.findMany({
              where: { parent_task_id: existing.parent_task_id, deleted_at: null },
              select: { task_id: true, stage: true },
            });
            const allCompleted = siblings.every((s) => s.task_id === taskId || s.stage === 'completed');
            if (allCompleted) {
              await tx.tasks.update({
                where: { task_id: existing.parent_task_id },
                data: {
                  stage: 'completed',
                  completed_at: new Date(),
                  completed_by: input.actor_emp_id,
                  self_approved: true,
                  updated_by: input.actor_emp_id,
                  updated_at: new Date(),
                },
              });
              await recordActiveSprintScopeEventTx(tx, {
                sprintId: parent.sprint_id,
                taskId: existing.parent_task_id,
                parentTaskId: null,
                eventType: 'completed',
                actorEmpId: input.actor_emp_id,
              });
              await tx.activity_logs.create({
                data: {
                  entity_type: 'TASK',
                  entity_id: existing.parent_task_id,
                  event: 'approved',
                  summary: 'All sub tasks approved. Main task approved automatically.',
                  details: {
                    from_stage: parent.stage,
                    to_stage: 'completed',
                  },
                  performed_by: input.actor_emp_id,
                },
              });

              await tx.calendar_events.updateMany({
                where: { task_id: existing.parent_task_id, deleted_at: null },
                data: {
                  status: 'completed',
                  updated_by: input.actor_emp_id,
                  updated_at: new Date(),
                },
              });
            }
          }
          // 2. If subtask is placed on hold -> place parent on hold if currently assigned or in_progress
          else if (toStage === 'hold') {
            if (parent.stage === 'assigned' || parent.stage === 'in_progress') {
              const holdReason = `Sub-task ${existing.task_code || `#${taskId}`} on hold: ${input.hold_reason || 'Sub-task paused'}`;
              await tx.tasks.update({
                where: { task_id: existing.parent_task_id },
                data: {
                  stage: 'hold',
                  hold_reason: holdReason,
                  updated_by: input.actor_emp_id,
                  updated_at: new Date(),
                },
              });
              await tx.activity_logs.create({
                data: {
                  entity_type: 'TASK',
                  entity_id: existing.parent_task_id,
                  event: 'stage_changed',
                  summary: holdReason,
                  details: {
                    from_stage: parent.stage,
                    to_stage: 'hold',
                    note: holdReason,
                  },
                  performed_by: input.actor_emp_id,
                },
              });
            }
          }
          // 3. If subtask moved to in_progress -> ensure parent is in_progress
          else if (toStage === 'in_progress') {
            if (parent.stage === 'assigned') {
              await tx.tasks.update({
                where: { task_id: existing.parent_task_id },
                data: {
                  stage: 'in_progress',
                  updated_by: input.actor_emp_id,
                  updated_at: new Date(),
                },
              });
              await tx.activity_logs.create({
                data: {
                  entity_type: 'TASK',
                  entity_id: existing.parent_task_id,
                  event: 'stage_changed',
                  summary: `Sub-task ${existing.task_code || `#${taskId}`} started.`,
                  details: {
                    from_stage: 'assigned',
                    to_stage: 'in_progress',
                  },
                  performed_by: input.actor_emp_id,
                },
              });
            } else if (parent.stage === 'hold') {
              // Check if any other subtask is still on hold
              const otherHold = await tx.tasks.findFirst({
                where: {
                  parent_task_id: existing.parent_task_id,
                  task_id: { not: taskId },
                  stage: 'hold',
                  deleted_at: null,
                },
              });
              if (!otherHold) {
                await tx.tasks.update({
                  where: { task_id: existing.parent_task_id },
                  data: {
                    stage: 'in_progress',
                    hold_reason: null,
                    updated_by: input.actor_emp_id,
                    updated_at: new Date(),
                  },
                });
                await tx.activity_logs.create({
                  data: {
                    entity_type: 'TASK',
                    entity_id: existing.parent_task_id,
                    event: 'stage_changed',
                    summary: `Sub-task ${existing.task_code || `#${taskId}`} resumed.`,
                    details: {
                      from_stage: 'hold',
                      to_stage: 'in_progress',
                    },
                    performed_by: input.actor_emp_id,
                  },
                });
              }
            }
          }
          // 4. If subtask submitted (requested) -> if all siblings submitted or completed, move parent to requested
          else if (toStage === 'requested' && parent.stage === 'in_progress') {
            const siblings: any[] = await tx.tasks.findMany({
              where: { parent_task_id: existing.parent_task_id, deleted_at: null },
              select: { task_id: true, stage: true, qa_assignee_id: true },
            });
            const allSubmittedOrDone = siblings.every(
              (s) => s.task_id === taskId || s.stage === 'requested' || s.stage === 'completed',
            );
            if (allSubmittedOrDone) {
              // Sub-tasks that already went through QA do not need the parent tested a second time.
              const toQa = Boolean(parent.qa_assignee_id) && !siblings.every((x) => x.qa_assignee_id);
              await tx.tasks.update({
                where: { task_id: existing.parent_task_id },
                data: toQa
                  ? { stage: 'in_qa', updated_by: input.actor_emp_id, updated_at: new Date() }
                  : { stage: 'requested', requested_at: new Date(), updated_by: input.actor_emp_id, updated_at: new Date() },
              });
              await tx.activity_logs.create({
                data: {
                  entity_type: 'TASK',
                  entity_id: existing.parent_task_id,
                  event: toQa ? 'stage_changed' : 'requested',
                  summary: toQa ? 'All sub-tasks finished. Sent to QA.' : 'All sub-tasks submitted for approval.',
                  details: {
                    from_stage: 'in_progress',
                    to_stage: toQa ? 'in_qa' : 'requested',
                  },
                  performed_by: input.actor_emp_id,
                },
              });
            }
          }
        }
      }

      if (existing.project_id) {
        await this.enqueueAutomationTx(
          tx,
          eventIds,
          {
            projectId: existing.project_id,
            taskId,
            triggerType: 'status_changed',
            initiatorEmpId: input.actor_emp_id,
            payload: { fromStage, toStage },
          },
          input.automation_context,
        );

        if (toStage === 'completed' && existing.parent_task_id) {
          const openSiblings = await tx.tasks.count({
            where: {
              parent_task_id: existing.parent_task_id,
              deleted_at: null,
              stage: { not: 'completed' },
              task_id: { not: taskId },
            },
          });
          if (openSiblings === 0) {
            await this.enqueueAutomationTx(
              tx,
              eventIds,
              {
                projectId: existing.project_id,
                taskId: existing.parent_task_id,
                triggerType: 'all_subtasks_done',
                initiatorEmpId: input.actor_emp_id,
                payload: { completedChildTaskId: taskId },
              },
              input.automation_context,
            );
          }
        }
      }

      return this.fetchTaskEntity(taskId, tx);
    });
    this.automationDispatch?.dispatch(eventIds);
    return result;
  }

  async trackWorkSession(taskId: number, input: TrackWorkSessionRepoInput): Promise<TaskEntity> {
    return this.prisma.$transaction(async (tx) => {
      const taskSelect = {
        task_id: true,
        task_code: true,
        title: true,
        stage: true,
        parent_task_id: true,
        has_sub_tasks: true,
        started_at: true,
        actual_minutes: true,
        is_timer_running: true,
        timer_started_at: true,
        timer_started_by: true,
        work_logs: true,
        qa_assignee_id: true,
        lead_employee_id: true,
        issue_type_lookup: { select: { code: true } },
        task_assignees: { where: { deleted_at: null }, select: { employee_id: true } },
      } as const;

      let existing = await tx.tasks.findUnique({
        where: { task_id: taskId },
        select: taskSelect,
      });
      if (!existing) throw new Error(`Task #${taskId} not found`);

      // If called on parent task with sub-tasks, redirect action to the caller's assigned subtask
      // The tester logs QA time on the task that is In QA itself, never on a developer's sub-task.
      const testerOnThisTask = existing.stage === 'in_qa' && existing.qa_assignee_id === input.actor_emp_id;
      if (existing.has_sub_tasks && !testerOnThisTask) {
        const callerSubTask = await tx.tasks.findFirst({
          where: {
            parent_task_id: taskId,
            deleted_at: null,
            task_assignees: {
              some: { employee_id: input.actor_emp_id, deleted_at: null },
            },
          },
          select: taskSelect,
        });

        if (callerSubTask) {
          taskId = callerSubTask.task_id;
          existing = callerSubTask;
        } else {
          throw new Error('This task has sub-tasks. Please track time on individual sub-tasks.');
        }
      }

      if (existing.stage === 'completed') {
        throw new Error('Timers cannot run on completed tasks.');
      }

      const now = new Date();
      const updateData: any = {
        updated_by: input.actor_emp_id,
        updated_at: now,
      };
      const pausedOthers: Array<{ task_id: number; task_code: string; title: string; logged_minutes: number }> = [];

      if (input.action === 'start') {
        // A timer that is already running keeps running; starting again would throw its elapsed time away.
        if (existing.is_timer_running) return this.fetchTaskEntity(taskId, tx);

        // One running timer per person (Jira / Tempo): starting this one pauses the others
        const others = await tx.tasks.findMany({
          where: { is_timer_running: true, timer_started_by: input.actor_emp_id, deleted_at: null, task_id: { not: taskId } },
          select: TIMER_TASK_SELECT,
        });
        for (const other of others) {
          const res = await pauseRunningTimerTx(tx, other as TimerTaskRow, { id: input.actor_emp_id, name: input.actor_name }, now, {
            reason: 'switched',
          });
          pausedOthers.push({ task_id: other.task_id, task_code: other.task_code, title: other.title, logged_minutes: res.loggedMinutes });
        }

        if (existing.stage === 'assigned') {
          updateData.stage = 'in_progress';
        }
        updateData.is_timer_running = true;
        updateData.timer_started_at = now;
        updateData.timer_started_by = input.actor_emp_id;
        updateData.timer_paused_reason = null;
        updateData.timer_paused_at = null;
        updateData.timer_paused_by = null;
        if (!existing.started_at) {
          updateData.started_at = now;
        }

        await tx.tasks.update({
          where: { task_id: taskId },
          data: updateData,
        });

        await tx.activity_logs.create({
          data: {
            entity_type: 'TASK',
            entity_id: taskId,
            event: existing.stage === 'assigned' ? 'stage_changed' : 'edited',
            summary: existing.started_at ? 'Work session resumed' : 'Work started',
            details: {
              from_stage: existing.stage,
              to_stage: existing.stage === 'assigned' ? 'in_progress' : existing.stage,
            },
            performed_by: input.actor_emp_id,
          },
        });

        if (existing.parent_task_id) {
          const parent = await tx.tasks.findUnique({
            where: { task_id: existing.parent_task_id },
            select: { task_id: true, stage: true, task_code: true },
          });
          if (parent && parent.stage === 'assigned') {
            await tx.tasks.update({
              where: { task_id: existing.parent_task_id },
              data: {
                stage: 'in_progress',
                updated_by: input.actor_emp_id,
                updated_at: now,
              },
            });
            await tx.activity_logs.create({
              data: {
                entity_type: 'TASK',
                entity_id: existing.parent_task_id,
                event: 'stage_changed',
                summary: `Sub-task ${existing.task_code || `#${taskId}`} started work.`,
                details: {
                  from_stage: 'assigned',
                  to_stage: 'in_progress',
                },
                performed_by: input.actor_emp_id,
              },
            });
          }
        }
      } else if (input.action === 'pause') {
        if (!existing.is_timer_running) return this.fetchTaskEntity(taskId, tx);
        await pauseRunningTimerTx(tx, existing as unknown as TimerTaskRow, { id: input.actor_emp_id, name: input.actor_name }, now, {
          note: input.note,
        });
      } else if (input.action === 'finish') {
        let elapsedSeconds = 0;
        if (existing.is_timer_running && existing.timer_started_at) {
          elapsedSeconds = Math.max(
            0,
            Math.floor((now.getTime() - new Date(existing.timer_started_at).getTime()) / 1000),
          );
        }
        const fallbackRunner = timerRunner(existing.work_logs);
        const runnerId = existing.timer_started_by ?? fallbackRunner?.id ?? input.actor_emp_id;
        const runner = existing.is_timer_running
          ? { id: runnerId, name: fallbackRunner?.name || input.actor_name }
          : null;
        const noteText = stoppedNote(input.note, runner, { id: input.actor_emp_id, name: input.actor_name });

        const sessionRes = existing.is_timer_running
          ? await recordTimerSessionTx(tx, {
              taskId,
              actorEmpId: input.actor_emp_id,
              startedByEmpId: runnerId,
              stage: existing.stage,
              qaAssigneeId: existing.qa_assignee_id ?? null,
              assigneeIds: existing.task_assignees.map((a) => a.employee_id),
              leadEmployeeId: existing.lead_employee_id ?? null,
              issueTypeCode: existing.issue_type_lookup?.code ?? null,
              startedAt: existing.timer_started_at,
              endedAt: now,
              elapsedSeconds,
              note: noteText,
            })
          : {
              loggedMinutes: 0,
              workLogId: null,
              category: 'development' as const,
              newActualMinutes: existing.actual_minutes ?? 0,
            };

        updateData.actual_minutes = sessionRes.newActualMinutes;
        updateData.is_timer_running = false;
        updateData.timer_started_at = null;
        updateData.timer_started_by = null;
        updateData.timer_paused_reason = null;
        updateData.timer_paused_at = null;
        updateData.timer_paused_by = null;
        // A task with a QA assignee goes to QA first; without one it is submitted for approval as before.
        const toQa = Boolean(existing.qa_assignee_id) && existing.stage !== 'in_qa';
        updateData.stage = toQa ? 'in_qa' : 'requested';
        updateData.review_note = null; // finished again, so an earlier rework note is closed
        if (!toQa) updateData.requested_at = now;

        await tx.tasks.update({
          where: { task_id: taskId },
          data: updateData,
        });

        await tx.activity_logs.create({
          data: {
            entity_type: 'TASK',
            entity_id: taskId,
            event: toQa ? 'stage_changed' : 'requested',
            summary: input.note || (toQa ? 'Work finished and sent to QA' : 'Work finished and submitted for approval'),
            details: {
              from_stage: existing.stage,
              to_stage: toQa ? 'in_qa' : 'requested',
              note: input.note || null,
            },
            performed_by: input.actor_emp_id,
          },
        });

        if (existing.parent_task_id && !toQa) {
          const siblings: any[] = await tx.tasks.findMany({
            where: { parent_task_id: existing.parent_task_id, deleted_at: null },
            select: { task_id: true, stage: true, qa_assignee_id: true },
          });
          const allSubmittedOrDone = siblings.every(
            (s) => s.task_id === taskId || s.stage === 'requested' || s.stage === 'completed',
          );
          if (allSubmittedOrDone) {
            const parentRow = await tx.tasks.findUnique({ where: { task_id: existing.parent_task_id }, select: { qa_assignee_id: true } });
            const parentToQa = Boolean(parentRow?.qa_assignee_id) && !siblings.every((x) => x.qa_assignee_id);
            await tx.tasks.update({
              where: { task_id: existing.parent_task_id },
              data: parentToQa
                ? { stage: 'in_qa', updated_by: input.actor_emp_id, updated_at: now }
                : { stage: 'requested', requested_at: now, updated_by: input.actor_emp_id, updated_at: now },
            });
            await tx.activity_logs.create({
              data: {
                entity_type: 'TASK',
                entity_id: existing.parent_task_id,
                event: parentToQa ? 'stage_changed' : 'requested',
                summary: parentToQa ? 'All sub-tasks finished. Sent to QA.' : 'All sub-tasks finished and submitted for approval.',
                details: {
                  from_stage: 'in_progress',
                  to_stage: parentToQa ? 'in_qa' : 'requested',
                },
                performed_by: input.actor_emp_id,
              },
            });
          }
        }
      }

      const entity = await this.fetchTaskEntity(taskId, tx);
      return pausedOthers.length ? { ...entity, paused_other_tasks: pausedOthers } : entity;
    });
  }

  async getBoard(filters?: TaskBoardFilters): Promise<TaskBoardResult> {
    const cards = await this.queryBoardCards(undefined, filters);
    return this.groupCardsByStage(cards);
  }

  async getAdminBoard(filters?: TaskBoardFilters): Promise<TaskBoardResult> {
    return this.getBoard(filters);
  }

  async getMyBoard(empId: number, filters?: TaskBoardFilters): Promise<TaskBoardResult> {
    const cards = await this.queryBoardCards(empId, filters);
    return this.groupCardsByStage(cards);
  }

  async getSummary(projectManagerId?: number | null): Promise<TaskSummaryResult> {
    return this.querySummary(undefined, projectManagerId);
  }

  async getAdminSummary(): Promise<TaskSummaryResult> {
    return this.getSummary();
  }

  async getMySummary(empId: number): Promise<TaskSummaryResult> {
    return this.querySummary(empId);
  }

  async getPendingReviewCount(projectManagerId?: number | null): Promise<number> {
    if (projectManagerId) return (await this.querySummary(undefined, projectManagerId)).requested;
    return this.prisma.tasks.count({
      where: {
        stage: 'requested',
        deleted_at: null,
      },
    });
  }

  async getPendingRequestsCount(): Promise<number> {
    return this.getPendingReviewCount();
  }

  async getHistory(taskId: number): Promise<TaskHistoryEntity[]> {
    const rows = await this.prisma.activity_logs.findMany({
      where: { entity_type: 'TASK', entity_id: taskId },
      include: { employees: true },
      orderBy: { log_id: 'desc' },
    });

    return rows.map((r: any) => {
      const details = (r.details as any) || {};
      const isAutomation = details.actor_type === 'automation';
      return {
        history_id: r.log_id.toString(),
        task_id: r.entity_id,
        event_type: r.event as any,
        actor_id: r.performed_by,
        actor_name: isAutomation
          ? `Automation (${details.automation_rule_name || 'Rule'})`
          : (r.employees?.name ?? null),
        from_stage: details.from_stage ?? null,
        to_stage: details.to_stage ?? null,
        note: details.note ?? r.summary ?? null,
        changes: details.changes ?? null,
        created_at: r.performed_at,
      };
    });
  }

  async getTaskHistory(taskId: number): Promise<TaskHistoryEntity[]> {
    return this.getHistory(taskId);
  }

  async getSubTasks(parentTaskId: number): Promise<TaskEntity[]> {
    const rows = await this.prisma.tasks.findMany({
      where: { parent_task_id: parentTaskId, deleted_at: null },
      orderBy: { task_id: 'asc' },
      select: { task_id: true },
    });
    return Promise.all(rows.map((r: any) => this.fetchTaskEntity(r.task_id, this.prisma)));
  }

  async getProjectActiveMemberIds(projectId: number): Promise<number[]> {
    const [proj, members] = await Promise.all([
      this.prisma.projects.findUnique({
        where: { project_id: projectId },
        select: { project_manager_id: true, deleted_at: true },
      }),
      this.prisma.project_members.findMany({
        where: {
          project_id: projectId,
          deleted_at: null,
          employees_project_members_employee_idToemployees: {
            deleted_at: null,
            status: 'Active',
          },
        },
        select: { employee_id: true },
      }),
    ]);
    if (!proj || proj.deleted_at) return [];
    const ids = new Set<number>();
    if (proj.project_manager_id) ids.add(proj.project_manager_id);
    members.forEach((m) => ids.add(m.employee_id));
    return Array.from(ids);
  }

  async getSprintInfo(
    sprintId: number,
  ): Promise<{ sprint_id: number; project_id: number; sprint_name: string; status: string } | null> {
    const sp = await this.prisma.project_sprints.findUnique({
      where: { sprint_id: sprintId },
      select: { sprint_id: true, project_id: true, sprint_name: true, status: true, deleted_at: true },
    });
    if (!sp || sp.deleted_at) return null;
    return {
      sprint_id: sp.sprint_id,
      project_id: sp.project_id,
      sprint_name: sp.sprint_name,
      status: sp.status,
    };
  }

  async moveTaskSprint(taskId: number, sprintId: number | null, actorEmpId: number): Promise<TaskEntity> {
    const eventIds: number[] = [];
    const moved = await this.prisma.$transaction(async (tx) => {
      const task = await tx.tasks.findUnique({ where: { task_id: taskId } });
      if (!task || task.deleted_at) {
        throw new TaskNotFoundError(taskId);
      }
      if (task.parent_task_id != null) {
        throw new Error('Sub-tasks move together with their parent task.');
      }
      if (task.project_id == null) {
        throw new Error('Personal or quick tasks cannot be moved into a sprint.');
      }
      if (task.stage === 'completed') {
        throw new Error('Completed tasks cannot be moved between sprints or backlog.');
      }

      if (task.sprint_id === sprintId) {
        return this.fetchTaskEntity(taskId, tx);
      }

      if (task.sprint_id != null) {
        const src = await tx.project_sprints.findUnique({ where: { sprint_id: task.sprint_id } });
        if (src && !src.deleted_at && src.status === 'completed') {
          throw new Error('Tasks cannot be moved out of a completed sprint.');
        }
      }

      let targetName = 'Backlog';
      if (sprintId != null) {
        const dst = await tx.project_sprints.findUnique({ where: { sprint_id: sprintId } });
        if (!dst || dst.deleted_at || dst.project_id !== task.project_id) {
          throw new Error('Selected sprint does not belong to this task project.');
        }
        if (dst.status === 'completed') {
          throw new Error('Tasks cannot be moved into a completed sprint.');
        }
        targetName = dst.sprint_name;
      }

      const pts = task.story_points != null ? Number(task.story_points) : null;
      if (task.sprint_id != null) {
        await recordActiveSprintScopeEventTx(tx, {
          sprintId: task.sprint_id,
          taskId,
          parentTaskId: null,
          eventType: 'removed',
          oldPoints: pts,
          actorEmpId,
        });
      }
      if (sprintId != null) {
        await recordActiveSprintScopeEventTx(tx, {
          sprintId,
          taskId,
          parentTaskId: null,
          eventType: 'added',
          newPoints: pts,
          actorEmpId,
        });
      }

      const tailRows: Array<{ rank: string | null }> = await tx.$queryRawUnsafe(
        `SELECT rank FROM tasks
         WHERE deleted_at IS NULL AND parent_task_id IS NULL
           AND project_id = $1 AND sprint_id IS NOT DISTINCT FROM $2
           AND task_id <> $3
         ORDER BY rank DESC NULLS LAST, created_at ASC, task_id ASC
         LIMIT 1 FOR UPDATE;`,
        task.project_id,
        sprintId,
        taskId,
      );
      const nextRank = rankBetween(tailRows[0]?.rank ?? null, null).rank;

      await tx.tasks.update({
        where: { task_id: taskId },
        data: { sprint_id: sprintId, rank: nextRank, updated_at: new Date(), updated_by: actorEmpId },
      });
      await tx.tasks.updateMany({
        where: { parent_task_id: taskId, deleted_at: null },
        data: { sprint_id: sprintId, updated_at: new Date(), updated_by: actorEmpId },
      });

      await tx.activity_logs.create({
        data: {
          entity_type: 'PROJECT',
          entity_id: task.project_id,
          event: 'task_sprint_changed',
          summary: `Task ${task.task_code} was moved to ${targetName}.`,
          performed_by: actorEmpId,
        },
      });
      await tx.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: taskId,
          event: 'edited',
          summary: `Sprint updated to ${targetName}`,
          details: { note: `Sprint updated to ${targetName}` },
          performed_by: actorEmpId,
        },
      });

      await this.enqueueAutomationTx(tx, eventIds, {
        projectId: task.project_id,
        taskId,
        triggerType: 'field_changed',
        initiatorEmpId: actorEmpId,
        payload: { fieldKey: 'sprint', fromSprintId: task.sprint_id, toSprintId: sprintId },
      });

      return this.fetchTaskEntity(taskId, tx);
    });
    this.automationDispatch?.dispatch(eventIds);
    return moved;
  }

  async softDeleteTask(taskId: number, actorEmpId: number): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const task = await tx.tasks.findUnique({ where: { task_id: taskId } });
      if (!task || task.deleted_at) {
        throw new TaskNotFoundError(taskId);
      }
      if (task.stage === 'completed') {
        throw new Error('Completed tasks cannot be deleted.');
      }

      if (task.parent_task_id == null && task.sprint_id != null) {
        await recordActiveSprintScopeEventTx(tx, {
          sprintId: task.sprint_id,
          taskId,
          parentTaskId: null,
          eventType: 'removed',
          oldPoints: task.story_points != null ? Number(task.story_points) : null,
          actorEmpId,
        });
      }

      const now = new Date();
      await tx.tasks.update({
        where: { task_id: taskId },
        data: {
          deleted_at: now,
          deleted_by: actorEmpId,
          is_timer_running: false,
          timer_started_at: null,
          timer_started_by: null,
        },
      });
      await tx.tasks.updateMany({
        where: { parent_task_id: taskId, deleted_at: null },
        data: {
          deleted_at: now,
          deleted_by: actorEmpId,
          is_timer_running: false,
          timer_started_at: null,
          timer_started_by: null,
        },
      });
      await tx.calendar_events.updateMany({
        where: { task_id: taskId, deleted_at: null },
        data: { deleted_at: now, deleted_by: actorEmpId },
      });
      await tx.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: taskId,
          event: 'deleted',
          summary: `Task ${task.task_code} was deleted`,
          details: { note: `Task ${task.task_code} was deleted` },
          performed_by: actorEmpId,
        },
      });
    });
  }

  private async queryBoardCards(
    forEmpId?: number,
    filters?: TaskBoardFilters,
  ): Promise<TaskBoardCard[]> {
    const params: any[] = [];
    let pIdx = 1;

    let whereClause = 't.deleted_at IS NULL';

    if (forEmpId !== undefined && filters?.watching) {
      whereClause += ` AND EXISTS (
        SELECT 1 FROM task_watchers tw_me
        WHERE tw_me.task_id = t.task_id
          AND tw_me.employee_id = $${pIdx}
          AND tw_me.deleted_at IS NULL
      )
      AND NOT EXISTS (
        SELECT 1 FROM task_assignees ta_me
        WHERE ta_me.task_id = t.task_id
          AND ta_me.employee_id = $${pIdx}
          AND ta_me.deleted_at IS NULL
      )
      AND t.lead_employee_id IS DISTINCT FROM $${pIdx}
      AND (COALESCE(t.project_id, t_p.project_id) IS NULL OR proj.project_id IS NOT NULL)`;

      if (!filters.is_admin) {
        whereClause += ` AND (
          proj.project_manager_id = $${pIdx}
          OR t.qa_assignee_id = $${pIdx}
          OR EXISTS (
            SELECT 1 FROM tasks st_v
            JOIN task_assignees ta_v ON ta_v.task_id = st_v.task_id AND ta_v.deleted_at IS NULL
            WHERE st_v.parent_task_id = t.task_id
              AND st_v.deleted_at IS NULL
              AND ta_v.employee_id = $${pIdx}
          )
        )`;
      }
      params.push(forEmpId);
      pIdx++;
    } else if (forEmpId !== undefined) {
      // BFD Section 3.6: For a task with sub tasks, each employee sees their own sub task.
      whereClause += ` AND (
        (t.parent_task_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM task_assignees ta_st
          WHERE ta_st.task_id = t.task_id
            AND ta_st.employee_id = $${pIdx}
            AND ta_st.deleted_at IS NULL
        ))
        OR (t.parent_task_id IS NULL AND t.has_sub_tasks = false AND EXISTS (
          SELECT 1 FROM task_assignees ta_main
          WHERE ta_main.task_id = t.task_id
            AND ta_main.employee_id = $${pIdx}
            AND ta_main.deleted_at IS NULL
        ))
        OR (t.parent_task_id IS NULL AND t.has_sub_tasks = true AND t.lead_employee_id = $${pIdx} AND NOT EXISTS (
          SELECT 1 FROM tasks st_chk
          JOIN task_assignees ta_chk ON ta_chk.task_id = st_chk.task_id AND ta_chk.deleted_at IS NULL
          WHERE st_chk.parent_task_id = t.task_id AND ta_chk.employee_id = $${pIdx}
        ))
        OR (t.source = 'quick' AND t.created_by = $${pIdx})
        OR (t.qa_assignee_id = $${pIdx} AND t.stage IN ('in_qa', 'requested', 'completed'))
        -- The tester also sees the task while it is still in development, to plan the testing.
        -- Only the main task: its sub tasks carry the same tester and would show it twice.
        OR (t.qa_assignee_id = $${pIdx} AND t.parent_task_id IS NULL)
      )`;
      params.push(forEmpId);
      pIdx++;
    } else {
      whereClause += ' AND t.parent_task_id IS NULL';
    }
    // $1 is the viewer (when there is one): used below to mark the tasks they only test
    const viewerParam = forEmpId !== undefined ? '$1' : 'NULL::int';

    if (filters?.assignee_id) {
      whereClause += ` AND EXISTS (
        SELECT 1 FROM task_assignees ta_f
        WHERE ta_f.task_id = t.task_id
          AND ta_f.employee_id = $${pIdx++}
          AND ta_f.deleted_at IS NULL
      )`;
      params.push(filters.assignee_id);
    }

    if (filters?.search) {
      whereClause += ` AND (t.title ILIKE $${pIdx} OR t.task_code ILIKE $${pIdx} OR t.legacy_task_code ILIKE $${pIdx} OR EXISTS (SELECT 1 FROM task_key_history tkh WHERE tkh.task_id = t.task_id AND tkh.old_task_code ILIKE $${pIdx}))`;
      params.push(`%${filters.search}%`);
      pIdx++;
    }

    if (filters?.priority) {
      // Raw SQL sends the value as text, and Postgres will not compare an enum column to text without a cast
      whereClause += ` AND t.priority = $${pIdx++}::task_priority`;
      params.push(filters.priority);
    }

    if (filters?.task_type_id) {
      whereClause += ` AND t.task_type_id = $${pIdx++}`;
      params.push(filters.task_type_id);
    }

    if (filters?.issue_type_id) {
      whereClause += ` AND t.parent_task_id IS NULL AND (t.issue_type_id = $${pIdx} OR (t.issue_type_id IS NULL AND EXISTS (SELECT 1 FROM master_lookup ml_f WHERE ml_f.lookup_id = $${pIdx} AND ml_f.lookup_type = 'issue_type' AND ml_f.code = 'task' AND ml_f.deleted_at IS NULL)))`;
      params.push(filters.issue_type_id);
      pIdx++;
    }

    if (filters?.issue_type) {
      const code = filters.issue_type.trim().toLowerCase();
      if (code === 'subtask') {
        whereClause += ` AND t.parent_task_id IS NOT NULL`;
      } else if (code === 'task') {
        whereClause += ` AND t.parent_task_id IS NULL AND (ml_it.code = 'task' OR t.issue_type_id IS NULL)`;
      } else {
        whereClause += ` AND t.parent_task_id IS NULL AND ml_it.code = $${pIdx++}`;
        params.push(code);
      }
    }

    if (filters?.epic_id) {
      whereClause += ` AND COALESCE(t.epic_id, t_p.epic_id) = $${pIdx++}`;
      params.push(filters.epic_id);
    }

    if (filters?.fix_version_id) {
      whereClause += ` AND COALESCE(t.fix_version_id, t_p.fix_version_id) = $${pIdx++}`;
      params.push(filters.fix_version_id);
    }

    if (filters?.component_id) {
      whereClause += ` AND EXISTS (
        SELECT 1
        FROM task_components tc_f
        JOIN project_components pc_f ON pc_f.component_id = tc_f.component_id AND pc_f.deleted_at IS NULL
        WHERE tc_f.task_id = t.task_id
          AND tc_f.deleted_at IS NULL
          AND tc_f.component_id = $${pIdx++}
      )`;
      params.push(filters.component_id);
    }

    if (filters?.stage) {
      whereClause += ` AND t.stage = $${pIdx++}::task_stage`;
      params.push(filters.stage);
    }

    if (filters?.source) {
      whereClause += ` AND t.source = $${pIdx++}`;
      params.push(filters.source);
    }

    if (filters?.overdue_only) {
      whereClause += ` AND t.stage <> 'completed' AND t.due_date IS NOT NULL AND t.due_date < CURRENT_DATE`;
    }

    if (filters?.label) {
      whereClause += ` AND EXISTS (
        SELECT 1
        FROM task_label_assignments tla_f
        JOIN project_labels pl_f ON pl_f.label_id = tla_f.label_id AND pl_f.deleted_at IS NULL
        WHERE tla_f.task_id = t.task_id
          AND tla_f.deleted_at IS NULL
          AND LOWER(pl_f.name) = LOWER($${pIdx++})
      )`;
      params.push(filters.label.trim());
    }

    if (filters?.project_manager_id) {
      whereClause += ` AND ${this.managedByClause(pIdx++)}`;
      params.push(filters.project_manager_id);
    }

    const sql = `
      SELECT
        t.task_id,
        t.task_code,
        t.title,
        t.description,
        t.priority,
        t.task_type_id,
        ml.label AS task_type_label,
        t.issue_type_id,
        ml_it.code AS issue_type_code,
        ml_it.label AS issue_type_label,
        ep.epic_id AS epic_id,
        ep.epic_key AS epic_key,
        ep.name AS epic_name,
        ep.color AS epic_color,
        pv.version_id AS fix_version_id,
        pv.name AS fix_version_name,
        t.rank,
        TO_CHAR(t.due_date, 'YYYY-MM-DD') AS due_date,
        t.allocated_minutes,
        t.remaining_estimate_minutes,
        t.qa_estimate_minutes,
        t.overrun_notified_at,
        t.stage,
        t.source,
        t.hold_reason,
        t.has_sub_tasks,
        t.lead_employee_id,
        e_lead.name AS lead_employee_name,
        t.other_task_type,
        t.parent_task_id,
        t_p.task_code AS parent_task_code,
        t_p.title AS parent_task_title,
        proj.project_id AS project_id,
        proj.project_no AS project_no,
        proj.project_name AS project_name,
        (t.stage <> 'completed' AND t.due_date IS NOT NULL AND t.due_date < CURRENT_DATE) AS is_overdue,
        t.started_at,
        CASE
          WHEN t.has_sub_tasks = true THEN COALESCE(t.actual_minutes, 0) + COALESCE(
            (SELECT SUM(st.actual_minutes)::int FROM tasks st WHERE st.parent_task_id = t.task_id AND st.deleted_at IS NULL),
            0
          )
          ELSE COALESCE(t.actual_minutes, 0)
        END AS actual_minutes,
        CASE
          WHEN t.has_sub_tasks = true THEN (
            COALESCE(t.is_timer_running, false) OR EXISTS(
              SELECT 1 FROM tasks st WHERE st.parent_task_id = t.task_id AND st.deleted_at IS NULL AND st.is_timer_running = true
            )
          )
          ELSE COALESCE(t.is_timer_running, false)
        END AS is_timer_running,
        COALESCE(
          t.timer_started_at,
          CASE
            WHEN t.has_sub_tasks = true THEN (
              SELECT st.timer_started_at FROM tasks st
              WHERE st.parent_task_id = t.task_id AND st.deleted_at IS NULL AND st.is_timer_running = true
              ORDER BY st.timer_started_at ASC LIMIT 1
            )
            ELSE NULL
          END
        ) AS timer_started_at,
        t.requested_at,
        t.completed_at,
        t.created_at,
        t.created_by,
        e_cre.name AS created_by_name,
        t.qa_assignee_id,
        t.story_points,
        (t.qa_assignee_id = ${viewerParam} AND t.lead_employee_id IS DISTINCT FROM ${viewerParam} AND NOT EXISTS (
          SELECT 1 FROM task_assignees ta_me
          WHERE ta_me.task_id = t.task_id AND ta_me.employee_id = ${viewerParam} AND ta_me.deleted_at IS NULL
        )) AS as_tester,
        (
          SELECT COUNT(*)::int
          FROM tasks st
          WHERE st.parent_task_id = t.task_id AND st.deleted_at IS NULL
        ) AS sub_tasks_count,
        COALESCE(
          (
            SELECT JSON_AGG(
              JSON_BUILD_OBJECT(
                'employee_id', e.emp_id,
                'name', e.name,
                'email', e.email,
                'profile_picture_url', e.profile_picture
              )
            )
            FROM task_assignees ta
            JOIN employees e ON ta.employee_id = e.emp_id AND e.deleted_at IS NULL
            WHERE ta.task_id = t.task_id AND ta.deleted_at IS NULL
          ),
          '[]'::json
        ) AS assignees,
        COALESCE(
          (
            SELECT JSON_AGG(
              JSON_BUILD_OBJECT(
                'label_id', pl.label_id,
                'project_id', pl.project_id,
                'name', pl.name,
                'color', pl.color,
                'description', pl.description
              ) ORDER BY pl.name ASC, pl.label_id ASC
            )
            FROM task_label_assignments tla
            JOIN project_labels pl ON pl.label_id = tla.label_id AND pl.deleted_at IS NULL
            WHERE tla.task_id = t.task_id AND tla.deleted_at IS NULL
          ),
          '[]'::json
        ) AS labels,
        COALESCE(
          (
            SELECT JSON_AGG(
              JSON_BUILD_OBJECT(
                'component_id', pc.component_id,
                'name', pc.name
              ) ORDER BY pc.name ASC, pc.component_id ASC
            )
            FROM task_components tc
            JOIN project_components pc ON pc.component_id = tc.component_id AND pc.deleted_at IS NULL
            WHERE tc.task_id = t.task_id AND tc.deleted_at IS NULL
          ),
          '[]'::json
        ) AS components,
        COALESCE(
          (
            SELECT JSON_AGG(blocker.task_code ORDER BY blocker.task_code ASC, blocker.task_id ASC)
            FROM task_links tl_blk
            JOIN master_lookup ml_blk
              ON ml_blk.lookup_id = tl_blk.link_type_id
              AND ml_blk.lookup_type = 'task_link_type'
              AND ml_blk.code = 'blocks'
              AND ml_blk.deleted_at IS NULL
            JOIN tasks blocker
              ON blocker.task_id = tl_blk.source_task_id
              AND blocker.deleted_at IS NULL
              AND blocker.stage <> 'completed'
            WHERE tl_blk.target_task_id = t.task_id
              AND tl_blk.deleted_at IS NULL
          ),
          '[]'::json
        ) AS blocked_by_codes,
        (
          SELECT COUNT(*)::int FROM attachments att
          WHERE att.entity_type = 'TASK' AND att.entity_id = t.task_id AND att.deleted_at IS NULL
        ) AS attachment_count
      FROM tasks t
      LEFT JOIN tasks t_p ON t.parent_task_id = t_p.task_id AND t_p.deleted_at IS NULL
      LEFT JOIN projects proj ON proj.project_id = COALESCE(t.project_id, t_p.project_id) AND proj.deleted_at IS NULL
      LEFT JOIN master_lookup ml ON t.task_type_id = ml.lookup_id AND ml.deleted_at IS NULL
      LEFT JOIN master_lookup ml_it ON t.issue_type_id = ml_it.lookup_id AND ml_it.deleted_at IS NULL
      LEFT JOIN project_epics ep ON ep.epic_id = COALESCE(t.epic_id, t_p.epic_id) AND ep.deleted_at IS NULL
      LEFT JOIN project_versions pv ON pv.version_id = COALESCE(t.fix_version_id, t_p.fix_version_id) AND pv.deleted_at IS NULL
      LEFT JOIN employees e_lead ON t.lead_employee_id = e_lead.emp_id AND e_lead.deleted_at IS NULL
      LEFT JOIN employees e_cre ON t.created_by = e_cre.emp_id AND e_cre.deleted_at IS NULL
      WHERE ${whereClause}
      ORDER BY t.rank ASC NULLS LAST, t.created_at DESC, t.task_id DESC;
    `;

    const rows: any[] = await this.prisma.$queryRawUnsafe(sql, ...params);

    return rows.map((r) => {
      const blockedCodes: string[] = Array.isArray(r.blocked_by_codes) ? r.blocked_by_codes : [];
      const resolvedIssueType = resolveDerivedIssueType({
        parentTaskId: r.parent_task_id ?? null,
        issueTypeId: r.issue_type_id ?? null,
        lookupCode: r.issue_type_code ?? null,
        lookupLabel: r.issue_type_label ?? null,
      });
      return {
        task_id: r.task_id,
        task_code: r.task_code,
        title: r.title,
        description: r.description,
        priority: r.priority,
        task_type_id: r.task_type_id,
        task_type_label: r.task_type_label,
        ...resolvedIssueType,
        epic_id: r.epic_id ?? null,
        epic_key: r.epic_key ?? null,
        epic_name: r.epic_name ?? null,
        epic_color: r.epic_color ?? null,
        fix_version_id: r.fix_version_id ?? null,
        fix_version_name: r.fix_version_name ?? null,
        rank: r.rank ?? null,
        due_date: r.due_date,
        allocated_minutes: r.allocated_minutes,
        remaining_estimate_minutes: r.remaining_estimate_minutes ?? null,
        effective_remaining_minutes: computeEffectiveRemainingMinutes({
          allocated_minutes: r.allocated_minutes,
          remaining_estimate_minutes: r.remaining_estimate_minutes ?? null,
          actual_minutes: r.actual_minutes ?? 0,
        }),
        qa_estimate_minutes: r.qa_estimate_minutes ?? null,
        overrun_notified_at: r.overrun_notified_at ? new Date(r.overrun_notified_at) : null,
        is_over_estimate: isTaskOverEstimate({
          allocated_minutes: r.allocated_minutes,
          actual_minutes: r.actual_minutes ?? 0,
        }),
        stage: r.stage,
        source: r.source || 'personal',
        hold_reason: r.hold_reason,
        has_sub_tasks: Boolean(r.has_sub_tasks),
        sub_tasks_count: r.sub_tasks_count ?? 0,
        lead_employee_id: r.lead_employee_id,
        lead_employee_name: r.lead_employee_name,
        other_task_type: r.other_task_type,
        parent_task_id: r.parent_task_id,
        parent_task_code: r.parent_task_code ?? null,
        parent_task_title: r.parent_task_title ?? null,
        project_id: r.project_id ?? null,
        project_no: r.project_no ?? null,
        project_name: r.project_name ?? null,
        is_overdue: Boolean(r.is_overdue),
        started_at: r.started_at ? new Date(r.started_at) : null,
        actual_minutes: r.actual_minutes ?? 0,
        is_timer_running: Boolean(r.is_timer_running),
        timer_started_at: r.timer_started_at ? new Date(r.timer_started_at) : null,
        requested_at: r.requested_at ? new Date(r.requested_at) : null,
        completed_at: r.completed_at ? new Date(r.completed_at) : null,
        created_at: new Date(r.created_at),
        created_by: r.created_by ?? null,
        created_by_name: r.created_by_name ?? null,
        qa_assignee_id: r.qa_assignee_id ?? null,
        story_points: r.story_points != null ? Number(r.story_points) : null,
        as_tester: Boolean(r.as_tester),
        assignees: (r.assignees || []).map((a: any) => ({
          employee_id: a.employee_id,
          name: a.name,
          email: a.email,
          avatar_url: this.signPhotoUrl(a.profile_picture_url),
        })),
        labels: Array.isArray(r.labels) ? r.labels : [],
        components: Array.isArray(r.components) ? r.components : [],
        is_blocked: blockedCodes.length > 0,
        blocked_by_count: blockedCodes.length,
        blocked_by_codes: blockedCodes,
        attachment_count: Number(r.attachment_count ?? 0),
      };
    });
  }

  private groupCardsByStage(cards: TaskBoardCard[]): TaskBoardResult {
    const columns: TaskBoardResult['columns'] = {
      assigned: [],
      in_progress: [],
      hold: [],
      requested: [],
      completed: [],
    };

    for (const card of cards) {
      // A task waiting for QA is still being worked on, so it stays in the In Progress column.
      const key = card.stage === 'in_qa' ? 'in_progress' : card.stage;
      if (columns[key]) {
        columns[key].push(card);
      }
    }

    return {
      columns,
      counts: {
        assigned: columns.assigned.length,
        in_progress: columns.in_progress.length,
        hold: columns.hold.length,
        requested: columns.requested.length,
        completed: columns.completed.length,
        total: cards.length,
      },
    };
  }

  /** True when the task (a subtask takes its parent's project) is in a project this employee manages. */
  private managedByClause(paramIndex: number): string {
    return `EXISTS (
      SELECT 1 FROM projects p_scope
      WHERE p_scope.project_id = COALESCE(t.project_id, (SELECT pt.project_id FROM tasks pt WHERE pt.task_id = t.parent_task_id))
        AND p_scope.project_manager_id = $${paramIndex}
        AND p_scope.deleted_at IS NULL
    )`;
  }

  private async querySummary(forEmpId?: number, projectManagerId?: number | null): Promise<TaskSummaryResult> {
    const params: any[] = [];
    let pIdx = 1;
    let whereClause = 't.deleted_at IS NULL';

    if (forEmpId !== undefined) {
      whereClause += ` AND (
        (t.parent_task_id IS NOT NULL AND EXISTS (
          SELECT 1 FROM task_assignees ta_st
          WHERE ta_st.task_id = t.task_id
            AND ta_st.employee_id = $${pIdx}
            AND ta_st.deleted_at IS NULL
        ))
        OR (t.parent_task_id IS NULL AND t.has_sub_tasks = false AND EXISTS (
          SELECT 1 FROM task_assignees ta_main
          WHERE ta_main.task_id = t.task_id
            AND ta_main.employee_id = $${pIdx}
            AND ta_main.deleted_at IS NULL
        ))
        OR (t.parent_task_id IS NULL AND t.has_sub_tasks = true AND t.lead_employee_id = $${pIdx} AND NOT EXISTS (
          SELECT 1 FROM tasks st_chk
          JOIN task_assignees ta_chk ON ta_chk.task_id = st_chk.task_id AND ta_chk.deleted_at IS NULL
          WHERE st_chk.parent_task_id = t.task_id AND ta_chk.employee_id = $${pIdx}
        ))
        OR (t.source = 'quick' AND t.created_by = $${pIdx})
        OR (t.qa_assignee_id = $${pIdx} AND t.stage IN ('in_qa', 'requested', 'completed'))
      )`;
      params.push(forEmpId);
    } else {
      whereClause += ' AND t.parent_task_id IS NULL';
    }

    if (projectManagerId) {
      whereClause += ` AND ${this.managedByClause(params.length + 1)}`;
      params.push(projectManagerId);
    }

    const sql = `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE t.stage IN ('assigned', 'in_progress', 'in_qa'))::int AS todo_or_in_progress,
        COUNT(*) FILTER (WHERE t.stage = 'hold')::int AS on_hold,
        COUNT(*) FILTER (WHERE t.stage = 'requested')::int AS submitted,
        COUNT(*) FILTER (WHERE t.stage = 'completed')::int AS approved,
        COUNT(*) FILTER (WHERE t.stage = 'assigned')::int AS assigned,
        COUNT(*) FILTER (WHERE t.stage IN ('in_progress', 'in_qa'))::int AS in_progress,
        COUNT(*) FILTER (WHERE t.stage = 'requested')::int AS requested,
        COUNT(*) FILTER (WHERE t.stage <> 'completed' AND t.due_date IS NOT NULL AND t.due_date < CURRENT_DATE)::int AS overdue,
        COUNT(*) FILTER (WHERE t.stage = 'completed' AND DATE(t.completed_at) = CURRENT_DATE)::int AS completed_today,
        COUNT(*) FILTER (WHERE t.stage = 'completed' AND DATE_TRUNC('month', t.completed_at) = DATE_TRUNC('month', CURRENT_DATE))::int AS completed_this_month
      FROM tasks t
      WHERE ${whereClause};
    `;

    const rows: any[] = await this.prisma.$queryRawUnsafe(sql, ...params);
    const row = rows[0] || {};

    return {
      total: row.total ?? 0,
      todo_or_in_progress: row.todo_or_in_progress ?? 0,
      on_hold: row.on_hold ?? 0,
      submitted: row.submitted ?? 0,
      approved: row.approved ?? 0,
      assigned: row.assigned ?? 0,
      in_progress: row.in_progress ?? 0,
      requested: row.requested ?? 0,
      overdue: row.overdue ?? 0,
      completed_today: row.completed_today ?? 0,
      completed_this_month: row.completed_this_month ?? 0,
    };
  }

  private async loadBlockedByCodesMap(tx: any, taskIds: number[]): Promise<Map<number, string[]>> {
    const map = new Map<number, string[]>();
    if (!taskIds.length) return map;
    const blockerRows = await tx.task_links.findMany({
      where: {
        target_task_id: { in: taskIds },
        deleted_at: null,
        master_lookup: {
          lookup_type: 'task_link_type',
          code: 'blocks',
          deleted_at: null,
        },
        tasks_task_links_source_task_idTotasks: {
          deleted_at: null,
          stage: { not: 'completed' },
        },
      },
      select: {
        target_task_id: true,
        tasks_task_links_source_task_idTotasks: { select: { task_code: true } },
      },
    });
    for (const b of blockerRows) {
      const list = map.get(b.target_task_id) ?? [];
      const code = b.tasks_task_links_source_task_idTotasks?.task_code;
      if (code && !list.includes(code)) list.push(code);
      map.set(b.target_task_id, list);
    }
    for (const list of map.values()) {
      list.sort();
    }
    return map;
  }

  private async loadTaskWorkLogTotalsMap(
    tx: any,
    taskIds: number[],
  ): Promise<Map<number, TaskCategoryTotals>> {
    const map = new Map<number, TaskCategoryTotals>();
    if (taskIds.length === 0) return map;
    const rows: any[] = await tx.$queryRaw`
      SELECT
        task_id,
        COALESCE(SUM(duration_minutes) FILTER (WHERE category = 'development'), 0)::int AS development_minutes,
        COALESCE(SUM(duration_minutes) FILTER (WHERE category = 'qa'), 0)::int AS qa_minutes,
        COALESCE(SUM(duration_minutes) FILTER (WHERE category = 'bug_fix'), 0)::int AS bug_fix_minutes,
        COALESCE(SUM(duration_minutes), 0)::int AS total_minutes
      FROM task_work_logs
      WHERE deleted_at IS NULL AND task_id = ANY(${taskIds}::int[])
      GROUP BY task_id
    `;
    for (const r of rows) {
      map.set(Number(r.task_id), {
        development_minutes: Number(r.development_minutes ?? 0),
        qa_minutes: Number(r.qa_minutes ?? 0),
        bug_fix_minutes: Number(r.bug_fix_minutes ?? 0),
        total_minutes: Number(r.total_minutes ?? 0),
      });
    }
    return map;
  }

  private async fetchTaskEntity(taskId: number, tx: any): Promise<TaskEntity> {
    const row = await tx.tasks.findUnique({
      where: { task_id: taskId },
      include: {
        master_lookup: true,
        issue_type_lookup: true,
        project_epics: { select: { epic_id: true, epic_key: true, name: true, color: true, deleted_at: true } },
        project_versions: { select: { version_id: true, name: true, deleted_at: true } },
        employees_tasks_completed_byToemployees: true,
        employees_tasks_created_byToemployees: true,
        employees_tasks_lead_employee_idToemployees: true,
        task_assignees: {
          where: { deleted_at: null },
          include: {
            employees_task_assignees_employee_idToemployees: true,
          },
        },
        task_label_assignments: {
          where: { deleted_at: null, project_labels: { deleted_at: null } },
          include: { project_labels: true },
        },
        task_components: {
          where: { deleted_at: null, project_components: { deleted_at: null } },
          include: { project_components: { select: { component_id: true, name: true } } },
        },
      },
    });

    if (!row) throw new Error(`Task #${taskId} not found`);

    // Fetch child sub tasks if parent
    let subTasks: TaskEntity[] | undefined = undefined;
    let subTasksCount = 0;
    let childRows: any[] = [];
    if (row.has_sub_tasks) {
      childRows = await tx.tasks.findMany({
        where: { parent_task_id: taskId, deleted_at: null },
        orderBy: [{ rank: { sort: 'asc', nulls: 'last' } }, { task_id: 'asc' }],
        include: {
          master_lookup: true,
          issue_type_lookup: true,
          employees_tasks_completed_byToemployees: true,
          employees_tasks_created_byToemployees: true,
          employees_tasks_lead_employee_idToemployees: true,
          task_assignees: {
            where: { deleted_at: null },
            include: {
              employees_task_assignees_employee_idToemployees: true,
            },
          },
          task_label_assignments: {
            where: { deleted_at: null, project_labels: { deleted_at: null } },
            include: { project_labels: true },
          },
          task_components: {
            where: { deleted_at: null, project_components: { deleted_at: null } },
            include: { project_components: { select: { component_id: true, name: true } } },
          },
        },
      });
    }

    const allIds = [taskId, ...childRows.map((c: any) => c.task_id)];
    const [blockedMap, totalsMap] = await Promise.all([
      this.loadBlockedByCodesMap(tx, allIds),
      this.loadTaskWorkLogTotalsMap(tx, allIds),
    ]);
    const zeroTotals = (): TaskCategoryTotals => ({
      development_minutes: 0,
      qa_minutes: 0,
      bug_fix_minutes: 0,
      total_minutes: 0,
    });

    if (row.has_sub_tasks) {
      subTasksCount = childRows.length;
      subTasks = childRows.map((cr: any) => {
        const subBlocked = blockedMap.get(cr.task_id) ?? [];
        return {
          task_id: cr.task_id,
          task_code: cr.task_code,
          title: cr.title,
          description: cr.description,
          priority: cr.priority,
          task_type_id: cr.task_type_id,
          task_type_label: cr.master_lookup?.label ?? null,
          ...resolveDerivedIssueType({
            parentTaskId: cr.parent_task_id ?? null,
            issueTypeId: cr.issue_type_id ?? null,
            lookupCode: cr.issue_type_lookup?.code ?? null,
            lookupLabel: cr.issue_type_lookup?.label ?? null,
          }),
          epic_id: row.project_epics && row.project_epics.deleted_at == null ? row.project_epics.epic_id : null,
          epic_key: row.project_epics && row.project_epics.deleted_at == null ? row.project_epics.epic_key : null,
          epic_name: row.project_epics && row.project_epics.deleted_at == null ? row.project_epics.name : null,
          epic_color: row.project_epics && row.project_epics.deleted_at == null ? row.project_epics.color : null,
          fix_version_id: row.project_versions && row.project_versions.deleted_at == null ? row.project_versions.version_id : null,
          fix_version_name: row.project_versions && row.project_versions.deleted_at == null ? row.project_versions.name : null,
          rank: cr.rank ?? null,
          start_date: cr.start_date ? cr.start_date.toISOString().slice(0, 10) : null,
          due_date: cr.due_date ? cr.due_date.toISOString().slice(0, 10) : null,
          allocated_minutes: cr.allocated_minutes,
          stage: cr.stage,
          qa_assignee_id: cr.qa_assignee_id ?? null,
          story_points: cr.story_points != null ? Number(cr.story_points) : null,
          review_note: cr.review_note,
          hold_reason: cr.hold_reason,
          source: (cr.source as TaskSource) || 'personal',
          parent_task_id: cr.parent_task_id,
          parent_task_code: row.task_code,
          parent_task_title: row.title,
          lead_employee_id: cr.lead_employee_id,
          lead_employee_name: cr.employees_tasks_lead_employee_idToemployees?.name ?? null,
          has_sub_tasks: false,
          other_task_type: cr.other_task_type,
          sub_tasks_count: 0,
          sub_tasks: [],
          started_at: cr.started_at,
          actual_minutes: cr.actual_minutes ?? 0,
          own_actual_minutes: cr.actual_minutes ?? 0,
          remaining_estimate_minutes: cr.remaining_estimate_minutes ?? null,
          effective_remaining_minutes: computeEffectiveRemainingMinutes({
            allocated_minutes: cr.allocated_minutes,
            remaining_estimate_minutes: cr.remaining_estimate_minutes ?? null,
            actual_minutes: cr.actual_minutes ?? 0,
          }),
          qa_estimate_minutes: cr.qa_estimate_minutes ?? null,
          overrun_notified_at: cr.overrun_notified_at ?? null,
          is_over_estimate: isTaskOverEstimate({
            allocated_minutes: cr.allocated_minutes,
            actual_minutes: cr.actual_minutes ?? 0,
          }),
          category_totals: totalsMap.get(cr.task_id) ?? zeroTotals(),
          own_category_totals: totalsMap.get(cr.task_id) ?? zeroTotals(),
          is_timer_running: Boolean(cr.is_timer_running),
          timer_started_at: cr.timer_started_at,
          timer_started_by: cr.timer_started_by ?? null,
          work_logs: (cr.work_logs as any) || [],
          requested_at: cr.requested_at,
          completed_at: cr.completed_at,
          completed_by: cr.completed_by,
          completed_by_name: cr.employees_tasks_completed_byToemployees?.name ?? null,
          self_approved: cr.self_approved,
          row_version: cr.row_version,
          created_at: cr.created_at,
          created_by: cr.created_by,
          created_by_name: cr.employees_tasks_created_byToemployees?.name ?? null,
          assignees: cr.task_assignees.map((a: any) => ({
            task_assignee_id: a.task_assignee_id,
            task_id: a.task_id,
            employee_id: a.employee_id,
            name: a.employees_task_assignees_employee_idToemployees?.name ?? '',
            email: a.employees_task_assignees_employee_idToemployees?.email ?? '',
            avatar_url: this.signPhotoUrl(
              a.employees_task_assignees_employee_idToemployees?.profile_picture,
            ),
          })),
          labels: (cr.task_label_assignments || [])
            .filter((a: any) => a.project_labels && a.project_labels.deleted_at === null)
            .map((a: any) => ({
              label_id: a.project_labels.label_id,
              project_id: a.project_labels.project_id,
              name: a.project_labels.name,
              color: a.project_labels.color,
              description: a.project_labels.description ?? null,
            }))
            .sort((x: any, y: any) => x.name.localeCompare(y.name)),
          components: (cr.task_components || [])
            .filter((tc: any) => tc.project_components)
            .map((tc: any) => ({
              component_id: tc.project_components.component_id,
              name: tc.project_components.name,
            }))
            .sort((x: any, y: any) => x.name.localeCompare(y.name)),
          is_blocked: subBlocked.length > 0,
          blocked_by_count: subBlocked.length,
          blocked_by_codes: subBlocked,
        };
      });
    }

    let parentTaskCode: string | null = null;
    let parentTaskTitle: string | null = null;
    let parentEpic: { epic_id: number; epic_key: string; name: string; color: string; deleted_at: Date | null } | null = null;
    let parentVersion: { version_id: number; name: string; deleted_at: Date | null } | null = null;
    let projectId: number | null = row.project_id ?? null;
    if (row.parent_task_id) {
      const p = await tx.tasks.findUnique({
        where: { task_id: row.parent_task_id },
        select: {
          task_code: true,
          title: true,
          project_id: true,
          project_epics: { select: { epic_id: true, epic_key: true, name: true, color: true, deleted_at: true } },
          project_versions: { select: { version_id: true, name: true, deleted_at: true } },
        },
      });
      if (p) {
        parentTaskCode = p.task_code;
        parentTaskTitle = p.title;
        projectId = projectId ?? p.project_id ?? null;
        parentEpic = p.project_epics ?? null;
        parentVersion = p.project_versions ?? null;
      }
    }
    const activeEpicRaw = row.parent_task_id ? parentEpic : row.project_epics;
    const activeEpic = activeEpicRaw && activeEpicRaw.deleted_at == null ? activeEpicRaw : null;
    const activeVersionRaw = row.parent_task_id ? parentVersion : row.project_versions;
    const activeVersion = activeVersionRaw && activeVersionRaw.deleted_at == null ? activeVersionRaw : null;
    const project = projectId
      ? await tx.projects.findUnique({
          where: { project_id: projectId },
          select: { project_id: true, project_no: true, project_name: true, project_manager_id: true },
        })
      : null;
    const qaAssignee = row.qa_assignee_id
      ? await tx.employees.findUnique({ where: { emp_id: row.qa_assignee_id }, select: { name: true } })
      : null;

    return {
      task_id: row.task_id,
      task_code: row.task_code,
      title: row.title,
      description: row.description,
      priority: row.priority,
      task_type_id: row.task_type_id,
      task_type_label: row.master_lookup?.label ?? null,
      ...resolveDerivedIssueType({
        parentTaskId: row.parent_task_id ?? null,
        issueTypeId: row.issue_type_id ?? null,
        lookupCode: row.issue_type_lookup?.code ?? null,
        lookupLabel: row.issue_type_lookup?.label ?? null,
      }),
      epic_id: activeEpic?.epic_id ?? null,
      epic_key: activeEpic?.epic_key ?? null,
      epic_name: activeEpic?.name ?? null,
      epic_color: activeEpic?.color ?? null,
      fix_version_id: activeVersion?.version_id ?? null,
      fix_version_name: activeVersion?.name ?? null,
      rank: row.rank ?? null,
      start_date: row.start_date ? row.start_date.toISOString().slice(0, 10) : null,
      due_date: row.due_date ? row.due_date.toISOString().slice(0, 10) : null,
      allocated_minutes: row.allocated_minutes,
      stage: row.stage,
      review_note: row.review_note,
      hold_reason: row.hold_reason,
      source: (row.source as TaskSource) || 'personal',
      parent_task_id: row.parent_task_id,
      parent_task_code: parentTaskCode,
      parent_task_title: parentTaskTitle,
      project_id: project?.project_id ?? null,
      project_no: project?.project_no ?? null,
      project_name: project?.project_name ?? null,
      sprint_id: row.sprint_id ?? null,
      project_manager_id: project?.project_manager_id ?? null,
      lead_employee_id: row.lead_employee_id,
      lead_employee_name: row.employees_tasks_lead_employee_idToemployees?.name ?? null,
      qa_assignee_id: row.qa_assignee_id ?? null,
      qa_assignee_name: qaAssignee?.name ?? null,
      story_points: row.story_points != null ? Number(row.story_points) : null,
      has_sub_tasks: Boolean(row.has_sub_tasks),
      other_task_type: row.other_task_type,
      sub_tasks_count: subTasksCount,
      sub_tasks: subTasks,
      started_at: row.started_at,
      own_actual_minutes: row.actual_minutes ?? 0,
      actual_minutes:
        row.has_sub_tasks && subTasks && subTasks.length > 0
          ? (row.actual_minutes ?? 0) + subTasks.reduce((sum: number, st: any) => sum + (st.actual_minutes || 0), 0)
          : (row.actual_minutes ?? 0),
      remaining_estimate_minutes: row.remaining_estimate_minutes ?? null,
      effective_remaining_minutes: computeEffectiveRemainingMinutes({
        allocated_minutes: row.allocated_minutes,
        remaining_estimate_minutes: row.remaining_estimate_minutes ?? null,
        actual_minutes:
          row.has_sub_tasks && subTasks && subTasks.length > 0
            ? (row.actual_minutes ?? 0) + subTasks.reduce((sum: number, st: any) => sum + (st.actual_minutes || 0), 0)
            : (row.actual_minutes ?? 0),
      }),
      qa_estimate_minutes: row.qa_estimate_minutes ?? null,
      overrun_notified_at: row.overrun_notified_at ?? null,
      is_over_estimate: isTaskOverEstimate({
        allocated_minutes: row.allocated_minutes,
        actual_minutes:
          row.has_sub_tasks && subTasks && subTasks.length > 0
            ? (row.actual_minutes ?? 0) + subTasks.reduce((sum: number, st: any) => sum + (st.actual_minutes || 0), 0)
            : (row.actual_minutes ?? 0),
      }),
      own_category_totals: totalsMap.get(row.task_id) ?? zeroTotals(),
      category_totals: (() => {
        const own = totalsMap.get(row.task_id) ?? zeroTotals();
        if (!row.has_sub_tasks || !subTasks || subTasks.length === 0) return own;
        return subTasks.reduce<TaskCategoryTotals>(
          (acc, st) => ({
            development_minutes: acc.development_minutes + (st.category_totals?.development_minutes ?? 0),
            qa_minutes: acc.qa_minutes + (st.category_totals?.qa_minutes ?? 0),
            bug_fix_minutes: acc.bug_fix_minutes + (st.category_totals?.bug_fix_minutes ?? 0),
            total_minutes: acc.total_minutes + (st.category_totals?.total_minutes ?? 0),
          }),
          { ...own },
        );
      })(),
      is_timer_running:
        row.has_sub_tasks && subTasks && subTasks.length > 0
          ? Boolean(row.is_timer_running) || subTasks.some((st: any) => st.is_timer_running)
          : Boolean(row.is_timer_running),
      timer_started_at:
        row.has_sub_tasks && subTasks && subTasks.length > 0
          ? (row.is_timer_running
              ? row.timer_started_at
              : subTasks.find((st: any) => st.is_timer_running)?.timer_started_at ?? null)
          : row.timer_started_at,
      timer_started_by: row.timer_started_by ?? null,
      work_logs: (row.work_logs as any) || [],
      requested_at: row.requested_at,
      completed_at: row.completed_at,
      completed_by: row.completed_by,
      completed_by_name: row.employees_tasks_completed_byToemployees?.name ?? null,
      self_approved: row.self_approved,
      row_version: row.row_version,
      created_at: row.created_at,
      created_by: row.created_by,
      created_by_name: row.employees_tasks_created_byToemployees?.name ?? null,
      assignees: row.task_assignees.map((a: any) => ({
        task_assignee_id: a.task_assignee_id,
        task_id: a.task_id,
        employee_id: a.employee_id,
        name: a.employees_task_assignees_employee_idToemployees?.name ?? '',
        email: a.employees_task_assignees_employee_idToemployees?.email ?? '',
        avatar_url: this.signPhotoUrl(
          a.employees_task_assignees_employee_idToemployees?.profile_picture,
        ),
      })),
      labels: (row.task_label_assignments || [])
        .filter((a: any) => a.project_labels && a.project_labels.deleted_at === null)
        .map((a: any) => ({
          label_id: a.project_labels.label_id,
          project_id: a.project_labels.project_id,
          name: a.project_labels.name,
          color: a.project_labels.color,
          description: a.project_labels.description ?? null,
        }))
        .sort((x: any, y: any) => x.name.localeCompare(y.name)),
      components: (row.task_components || [])
        .filter((tc: any) => tc.project_components)
        .map((tc: any) => ({
          component_id: tc.project_components.component_id,
          name: tc.project_components.name,
        }))
        .sort((x: any, y: any) => x.name.localeCompare(y.name)),
      is_blocked: (blockedMap.get(row.task_id)?.length ?? 0) > 0,
      blocked_by_count: blockedMap.get(row.task_id)?.length ?? 0,
      blocked_by_codes: blockedMap.get(row.task_id) ?? [],
    };
  }

  private signPhotoUrl(key: string | null | undefined): string | null {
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

  private async syncTaskCalendarEvent(
    tx: any,
    taskId: number,
    taskCode: string,
    title: string,
    description: string | null | undefined,
    dueDate: Date | string | null | undefined,
    allocatedMinutes: number | null | undefined,
    assigneeIds: number[],
    leadEmployeeId: number | null | undefined,
    actorEmpId: number,
    isCompleted = false,
  ): Promise<void> {
    if (!assigneeIds || assigneeIds.length === 0) {
      return;
    }

    let eventDate: Date;
    if (dueDate) {
      if (typeof dueDate === 'string') {
        const parts = dueDate.slice(0, 10).split('-').map(Number);
        if (parts.length === 3 && !isNaN(parts[0]) && !isNaN(parts[1]) && !isNaN(parts[2])) {
          eventDate = new Date(parts[0], parts[1] - 1, parts[2], 9, 0, 0);
        } else {
          eventDate = new Date(dueDate);
        }
      } else {
        eventDate = new Date(dueDate);
      }
    } else {
      eventDate = new Date();
    }

    const year = eventDate.getFullYear();
    const month = eventDate.getMonth() + 1;
    const day = eventDate.getDate();

    const durationMins = allocatedMinutes && allocatedMinutes > 0 ? allocatedMinutes : 60;
    const durationMs = durationMins * 60 * 1000;

    const distinctEmployees = Array.from(
      new Set([...assigneeIds, ...(leadEmployeeId ? [leadEmployeeId] : [])]),
    );
    const organizerId = leadEmployeeId || distinctEmployees[0] || actorEmpId;
    const attendeeIds = distinctEmployees.filter((id) => id !== organizerId);

    const dayStart = new Date(year, month - 1, day, 0, 0, 0);
    const dayEnd = new Date(year, month - 1, day, 23, 59, 59);

    const existingOnDay = await tx.calendar_events.findMany({
      where: {
        deleted_at: null,
        task_id: { not: taskId },
        start_time: { gte: dayStart, lte: dayEnd },
        OR: [
          { organizer_id: organizerId },
          { calendar_event_attendees: { some: { employee_id: organizerId, deleted_at: null } } },
        ],
      },
      orderBy: { start_time: 'asc' },
      select: { start_time: true, end_time: true },
    });

    let chosenStart = new Date(year, month - 1, day, 9, 0, 0);
    for (let h = 9; h <= 17; h++) {
      const candStart = new Date(year, month - 1, day, h, 0, 0);
      const candEnd = new Date(candStart.getTime() + durationMs);

      const hasConflict = existingOnDay.some((ev: any) => {
        const evS = new Date(ev.start_time).getTime();
        const evE = new Date(ev.end_time).getTime();
        return candStart.getTime() < evE && candEnd.getTime() > evS;
      });

      if (!hasConflict) {
        chosenStart = candStart;
        break;
      }
    }

    const chosenEnd = new Date(chosenStart.getTime() + durationMs);

    const existing = await tx.calendar_events.findFirst({
      where: { task_id: taskId, deleted_at: null },
      select: { event_id: true },
    });

    if (existing) {
      await tx.calendar_events.update({
        where: { event_id: existing.event_id },
        data: {
          title: `[${taskCode}] ${title}`,
          description: description ?? null,
          start_time: chosenStart,
          end_time: chosenEnd,
          status: isCompleted ? 'completed' : 'scheduled',
          organizer_id: organizerId,
          updated_by: actorEmpId,
          updated_at: new Date(),
        },
      });

      await tx.calendar_event_attendees.updateMany({
        where: { event_id: existing.event_id, deleted_at: null },
        data: { deleted_at: new Date(), deleted_by: actorEmpId },
      });

      if (attendeeIds.length > 0) {
        await tx.calendar_event_attendees.createMany({
          data: attendeeIds.map((empId) => ({
            event_id: existing.event_id,
            employee_id: empId,
            response_status: 'accepted',
            created_by: actorEmpId,
          })),
        });
      }
    } else {
      const createdEvent = await tx.calendar_events.create({
        data: {
          event_type: 'task_block',
          title: `[${taskCode}] ${title}`,
          description: description ?? null,
          start_time: chosenStart,
          end_time: chosenEnd,
          is_all_day: false,
          status: isCompleted ? 'completed' : 'scheduled',
          task_id: taskId,
          organizer_id: organizerId,
          created_by: actorEmpId,
        },
      });

      if (attendeeIds.length > 0) {
        await tx.calendar_event_attendees.createMany({
          data: attendeeIds.map((empId) => ({
            event_id: createdEvent.event_id,
            employee_id: empId,
            response_status: 'accepted',
            created_by: actorEmpId,
          })),
        });
      }
    }
  }

  private async autoWatchTx(
    tx: any,
    taskId: number,
    employeeIds: number[],
    addedBy: number | null,
  ): Promise<void> {
    const cleanIds = Array.from(
      new Set(employeeIds.filter((id) => Number.isInteger(id) && id > 0)),
    );
    if (cleanIds.length === 0) return;

    await tx.$executeRaw`
      INSERT INTO task_watchers (task_id, employee_id, added_by, created_by)
      SELECT ${taskId}, e.emp_id, ${addedBy}, ${addedBy}
      FROM employees e
      WHERE e.emp_id = ANY(${cleanIds}::int[])
        AND e.deleted_at IS NULL
        AND e.status = 'Active'
      ON CONFLICT (task_id, employee_id) WHERE deleted_at IS NULL DO NOTHING;
    `;
  }

  async reopenTask(
    taskId: number,
    input: { reason: string; actor_emp_id: number; actor_name: string },
  ): Promise<{ task: TaskEntity; reopenedParent: TaskEntity | null }> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.tasks.findFirst({
        where: { task_id: taskId, deleted_at: null },
        include: {
          task_assignees: {
            where: { deleted_at: null },
            select: { employee_id: true },
          },
        },
      });
      if (!existing) {
        throw new Error(`Task ${taskId} not found`);
      }

      const reason = input.reason.trim();
      await tx.tasks.update({
        where: { task_id: taskId },
        data: {
          stage: 'in_progress',
          completed_at: null,
          completed_by: null,
          self_approved: false,
          review_note: reason,
          updated_at: new Date(),
          updated_by: input.actor_emp_id,
        },
      });

      await tx.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: taskId,
          event: 'reopened',
          summary: `Task reopened by ${input.actor_name}: "${reason}"`,
          details: { from_stage: 'completed', to_stage: 'in_progress', note: reason },
          performed_by: input.actor_emp_id,
        },
      });

      await recordActiveSprintScopeEventTx(tx, {
        sprintId: existing.sprint_id,
        taskId,
        parentTaskId: existing.parent_task_id,
        eventType: 'reopened',
        actorEmpId: input.actor_emp_id,
      });

      await this.syncTaskCalendarEvent(
        tx,
        taskId,
        existing.task_code,
        existing.title,
        existing.description,
        existing.due_date,
        existing.allocated_minutes,
        existing.task_assignees.map((a) => a.employee_id),
        existing.lead_employee_id,
        input.actor_emp_id,
        false,
      );

      let reopenedParentId: number | null = null;
      if (existing.parent_task_id !== null) {
        const parent = await tx.tasks.findFirst({
          where: { task_id: existing.parent_task_id, deleted_at: null },
          include: {
            task_assignees: {
              where: { deleted_at: null },
              select: { employee_id: true },
            },
          },
        });
        if (parent && parent.stage === 'completed') {
          reopenedParentId = parent.task_id;
          await tx.tasks.update({
            where: { task_id: parent.task_id },
            data: {
              stage: 'in_progress',
              completed_at: null,
              completed_by: null,
              self_approved: false,
              review_note: reason,
              updated_at: new Date(),
              updated_by: input.actor_emp_id,
            },
          });

          await tx.activity_logs.create({
            data: {
              entity_type: 'TASK',
              entity_id: parent.task_id,
              event: 'reopened',
              summary: `Reopened because sub-task ${existing.task_code} was reopened: "${reason}"`,
              details: {
                from_stage: 'completed',
                to_stage: 'in_progress',
                note: reason,
                triggered_by_sub_task_id: taskId,
              },
              performed_by: input.actor_emp_id,
            },
          });

          await recordActiveSprintScopeEventTx(tx, {
            sprintId: parent.sprint_id,
            taskId: parent.task_id,
            parentTaskId: parent.parent_task_id,
            eventType: 'reopened',
            actorEmpId: input.actor_emp_id,
          });

          await this.syncTaskCalendarEvent(
            tx,
            parent.task_id,
            parent.task_code,
            parent.title,
            parent.description,
            parent.due_date,
            parent.allocated_minutes,
            parent.task_assignees.map((a) => a.employee_id),
            parent.lead_employee_id,
            input.actor_emp_id,
            false,
          );
        }
      }

      const task = await this.fetchTaskEntity(taskId, tx);
      const reopenedParent = reopenedParentId ? await this.fetchTaskEntity(reopenedParentId, tx) : null;
      return { task, reopenedParent };
    });
  }

  async convertQuickTask(
    taskId: number,
    input: {
      project_id: number;
      issue_type_id?: number | null;
      epic_id?: number | null;
      sprint_id?: number | null;
      actor_emp_id: number;
    },
  ): Promise<TaskEntity> {
    const eventIds: number[] = [];
    const converted = await this.prisma.$transaction(async (tx) => {
      // The task takes the project's next issue key, which the database only allows inside a move.
      await tx.$executeRawUnsafe(`SET LOCAL vernoxy.allow_task_move = 'on'`);
      const existing = await tx.tasks.findFirst({
        where: { task_id: taskId, deleted_at: null, project_id: null },
        select: {
          task_id: true,
          task_code: true,
          title: true,
          parent_task_id: true,
          story_points: true,
          other_tasks: {
            where: { deleted_at: null },
            orderBy: [{ created_at: 'asc' }, { task_id: 'asc' }],
            select: { task_id: true, task_code: true },
          },
        },
      });
      if (!existing) throw new TaskNotFoundError(taskId);

      const targetSprintId = input.sprint_id ?? null;
      const tailRows: Array<{ rank: string | null }> = await tx.$queryRaw`
        SELECT rank FROM tasks
        WHERE deleted_at IS NULL
          AND parent_task_id IS NULL
          AND project_id = ${input.project_id}
          AND sprint_id IS NOT DISTINCT FROM ${targetSprintId}
          AND rank IS NOT NULL
        ORDER BY rank DESC NULLS LAST, task_id DESC
        LIMIT 1
        FOR UPDATE;
      `;
      const tailRank = rankBetween(tailRows[0]?.rank ?? null, null).rank;

      const newCode = await nextProjectIssueKeyTx(tx, input.project_id);
      const updateData: any = {
        task_code: newCode,
        source: 'project',
        project_id: input.project_id,
        sprint_id: targetSprintId,
        rank: tailRank,
        updated_at: new Date(),
        updated_by: input.actor_emp_id,
      };
      if (input.issue_type_id !== undefined) updateData.issue_type_id = input.issue_type_id;
      if (input.epic_id !== undefined) updateData.epic_id = input.epic_id;

      await tx.tasks.update({
        where: { task_id: taskId },
        data: updateData,
      });

      // Sub-tasks go along, each with its own key. The old codes stay searchable through the key history.
      const renamed = [{ task_id: taskId, from: existing.task_code, to: newCode }];
      for (const sub of existing.other_tasks) {
        const subCode = await nextProjectIssueKeyTx(tx, input.project_id);
        await tx.tasks.update({
          where: { task_id: sub.task_id },
          data: {
            task_code: subCode,
            source: 'project',
            project_id: input.project_id,
            sprint_id: targetSprintId,
            updated_at: new Date(),
            updated_by: input.actor_emp_id,
          },
        });
        renamed.push({ task_id: sub.task_id, from: sub.task_code, to: subCode });
      }
      await tx.task_key_history.createMany({
        data: renamed.map((r) => ({
          task_id: r.task_id,
          old_task_code: r.from,
          new_task_code: r.to,
          old_project_id: null,
          new_project_id: input.project_id,
          moved_by: input.actor_emp_id,
        })),
      });

      const proj = await tx.projects.findUnique({
        where: { project_id: input.project_id },
        select: { project_no: true, project_name: true },
      });

      await tx.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: taskId,
          event: 'edited',
          summary: `Linked to project ${proj?.project_name ?? input.project_id} (${existing.task_code} is now ${newCode})`,
          details: {
            project_id: input.project_id,
            sprint_id: targetSprintId,
            old_task_code: existing.task_code,
            new_task_code: newCode,
          },
          performed_by: input.actor_emp_id,
        },
      });

      await tx.activity_logs.create({
        data: {
          entity_type: 'PROJECT',
          entity_id: input.project_id,
          event: 'task_created',
          summary: `Quick task ${existing.task_code} ("${existing.title}") was linked to this project as ${newCode}.`,
          performed_by: input.actor_emp_id,
        },
      });

      await recordActiveSprintScopeEventTx(tx, {
        sprintId: targetSprintId,
        taskId,
        parentTaskId: existing.parent_task_id,
        eventType: 'added',
        newPoints: existing.story_points != null ? Number(existing.story_points) : null,
        actorEmpId: input.actor_emp_id,
      });

      // A personal quick task enters the project now, so that project's "issue created" rules run once.
      await this.enqueueAutomationTx(tx, eventIds, {
        projectId: input.project_id,
        taskId,
        triggerType: 'issue_created',
        initiatorEmpId: input.actor_emp_id,
        payload: { source: 'quick_convert' },
      });

      return this.fetchTaskEntity(taskId, tx);
    }, ISSUE_CREATE_TX);
    this.automationDispatch?.dispatch(eventIds);
    return converted;
  }

  async cloneTask(
    taskId: number,
    input: {
      title: string;
      include_subtasks: boolean;
      include_links: boolean;
      include_labels_components: boolean;
      actor_emp_id: number;
    },
  ): Promise<TaskEntity> {
    const eventIds: number[] = [];
    const result = await this.prisma.$transaction(async (tx) => {
      const src = await tx.tasks.findFirst({
        where: { task_id: taskId, deleted_at: null },
        include: {
          task_assignees: { where: { deleted_at: null }, select: { employee_id: true } },
          task_label_assignments: { where: { deleted_at: null }, select: { label_id: true } },
          task_components: { where: { deleted_at: null }, select: { component_id: true } },
          other_tasks: {
            where: { deleted_at: null },
            orderBy: [{ rank: 'asc' }, { task_id: 'asc' }],
            include: {
              task_assignees: { where: { deleted_at: null }, select: { employee_id: true } },
              task_label_assignments: { where: { deleted_at: null }, select: { label_id: true } },
              task_components: { where: { deleted_at: null }, select: { component_id: true } },
            },
          },
        },
      });
      if (!src) throw new TaskNotFoundError(taskId);

      const nextCode =
        src.project_id != null
          ? await nextProjectIssueKeyTx(tx, src.project_id)
          : await this.getNextTaskCode(new Date().getFullYear());

      const [rank] = await generateBalancedRanks(1);
      const subTasksToClone = input.include_subtasks ? src.other_tasks : [];

      const cloned = await tx.tasks.create({
        data: {
          task_code: nextCode,
          title: input.title,
          description: src.description,
          priority: src.priority,
          task_type_id: src.task_type_id,
          issue_type_id: src.issue_type_id,
          epic_id: src.epic_id,
          fix_version_id: src.fix_version_id,
          due_date: src.due_date,
          start_date: src.start_date,
          allocated_minutes: src.allocated_minutes,
          remaining_estimate_minutes: src.allocated_minutes,
          story_points: src.story_points,
          stage: 'assigned',
          project_id: src.project_id,
          sprint_id: null,
          source: src.source,
          lead_employee_id: src.lead_employee_id,
          qa_assignee_id: src.qa_assignee_id,
          has_sub_tasks: subTasksToClone.length > 0,
          rank,
          actual_minutes: 0,
          created_by: input.actor_emp_id,
        },
      });

      const assigneeIds = Array.from(new Set(src.task_assignees.map((a) => a.employee_id)));
      if (assigneeIds.length > 0) {
        await tx.task_assignees.createMany({
          data: assigneeIds.map((empId) => ({
            task_id: cloned.task_id,
            employee_id: empId,
            created_by: input.actor_emp_id,
          })),
        });
      }

      const watcherIds = collectAutoWatcherIds({
        createdBy: input.actor_emp_id,
        assigneeIds,
        leadEmployeeId: src.lead_employee_id,
      });
      if (watcherIds.length > 0) {
        await tx.task_watchers.createMany({
          data: watcherIds.map((empId) => ({
            task_id: cloned.task_id,
            employee_id: empId,
            created_by: input.actor_emp_id,
          })),
          skipDuplicates: true,
        });
      }

      if (input.include_labels_components) {
        if (src.task_label_assignments.length > 0) {
          await tx.task_label_assignments.createMany({
            data: src.task_label_assignments.map((l) => ({
              task_id: cloned.task_id,
              label_id: l.label_id,
              created_by: input.actor_emp_id,
            })),
            skipDuplicates: true,
          });
        }
        if (src.task_components.length > 0) {
          await tx.task_components.createMany({
            data: src.task_components.map((c) => ({
              task_id: cloned.task_id,
              component_id: c.component_id,
              created_by: input.actor_emp_id,
            })),
            skipDuplicates: true,
          });
        }
      }

      if (subTasksToClone.length > 0) {
        const subRanks = await generateBalancedRanks(subTasksToClone.length);
        for (let i = 0; i < subTasksToClone.length; i++) {
          const sub = subTasksToClone[i]!;
          const subCode =
            src.project_id != null
              ? await nextProjectIssueKeyTx(tx, src.project_id)
              : await this.getNextTaskCode(new Date().getFullYear());
          const clonedSub = await tx.tasks.create({
            data: {
              task_code: subCode,
              title: sub.title,
              description: sub.description,
              priority: sub.priority,
              task_type_id: sub.task_type_id,
              due_date: sub.due_date,
              start_date: sub.start_date,
              allocated_minutes: sub.allocated_minutes,
              remaining_estimate_minutes: sub.allocated_minutes,
              story_points: sub.story_points,
              stage: 'assigned',
              project_id: src.project_id,
              sprint_id: null,
              source: src.source,
              parent_task_id: cloned.task_id,
              lead_employee_id: sub.lead_employee_id,
              qa_assignee_id: sub.qa_assignee_id,
              rank: subRanks[i],
              actual_minutes: 0,
              created_by: input.actor_emp_id,
            },
          });
          const subAssignees = Array.from(new Set(sub.task_assignees.map((a) => a.employee_id)));
          if (subAssignees.length > 0) {
            await tx.task_assignees.createMany({
              data: subAssignees.map((empId) => ({
                task_id: clonedSub.task_id,
                employee_id: empId,
                created_by: input.actor_emp_id,
              })),
            });
          }
          if (input.include_labels_components) {
            if (sub.task_label_assignments.length > 0) {
              await tx.task_label_assignments.createMany({
                data: sub.task_label_assignments.map((l) => ({
                  task_id: clonedSub.task_id,
                  label_id: l.label_id,
                  created_by: input.actor_emp_id,
                })),
                skipDuplicates: true,
              });
            }
            if (sub.task_components.length > 0) {
              await tx.task_components.createMany({
                data: sub.task_components.map((c) => ({
                  task_id: clonedSub.task_id,
                  component_id: c.component_id,
                  created_by: input.actor_emp_id,
                })),
                skipDuplicates: true,
              });
            }
          }
        }
      }

      // Copy custom field values on Clone (system creation skips required check)
      const srcCustomValues = await tx.task_custom_field_values.findMany({
        where: { task_id: taskId, deleted_at: null },
      });
      if (srcCustomValues.length > 0) {
        await tx.task_custom_field_values.createMany({
          data: srcCustomValues.map((v) => ({
            task_id: cloned.task_id,
            field_id: v.field_id,
            value_type: v.value_type,
            text_value: v.text_value,
            number_value: v.number_value,
            date_value: v.date_value,
            option_id: v.option_id,
            employee_id: v.employee_id,
            created_by: input.actor_emp_id,
          })),
        });
      }

      if (input.include_links) {
        const existingLinks = await tx.task_links.findMany({
          where: {
            deleted_at: null,
            OR: [{ source_task_id: taskId }, { target_task_id: taskId }],
          },
        });
        for (const link of existingLinks) {
          const newSource = link.source_task_id === taskId ? cloned.task_id : link.source_task_id;
          const newTarget = link.target_task_id === taskId ? cloned.task_id : link.target_task_id;
          if (newSource !== newTarget) {
            await tx.task_links.create({
              data: {
                source_task_id: newSource,
                target_task_id: newTarget,
                link_type_id: link.link_type_id,
                created_by: input.actor_emp_id,
              },
            }).catch(() => undefined);
          }
        }
      }

      // Add 'clones' link from new issue -> original issue
      const clonesLookup = await tx.master_lookup.findFirst({
        where: { lookup_type: 'task_link_type', code: 'clones', deleted_at: null, is_active: true },
        select: { lookup_id: true },
      });
      if (clonesLookup) {
        await tx.task_links.create({
          data: {
            source_task_id: cloned.task_id,
            target_task_id: taskId,
            link_type_id: clonesLookup.lookup_id,
            created_by: input.actor_emp_id,
          },
        });
      }

      await tx.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: cloned.task_id,
          event: 'task_created',
          summary: `Cloned from ${src.task_code}`,
          details: { cloned_from_task_id: taskId, cloned_from_code: src.task_code },
          performed_by: input.actor_emp_id,
        },
      });

      if (src.project_id != null) {
        await tx.activity_logs.create({
          data: {
            entity_type: 'PROJECT',
            entity_id: src.project_id,
            event: 'task_created',
            summary: `Issue ${cloned.task_code} ("${cloned.title}") was cloned from ${src.task_code}.`,
            performed_by: input.actor_emp_id,
          },
        });
        await this.enqueueAutomationTx(tx, eventIds, {
          projectId: src.project_id,
          taskId: cloned.task_id,
          triggerType: 'issue_created',
          initiatorEmpId: input.actor_emp_id,
        });
      }

      return this.fetchTaskEntity(cloned.task_id, tx);
    }, ISSUE_CREATE_TX);
    this.automationDispatch?.dispatch(eventIds);
    return result;
  }

  async getMoveProjectPreview(taskId: number, targetProjectId: number) {
    const [task, targetProj] = await Promise.all([
      this.prisma.tasks.findFirst({
        where: { task_id: taskId, deleted_at: null },
        include: {
          project_sprints: { select: { sprint_name: true } },
          project_epics: { select: { name: true, epic_key: true } },
          project_versions: { select: { name: true } },
          task_label_assignments: {
            where: { deleted_at: null },
            include: { project_labels: { select: { name: true } } },
          },
          task_components: {
            where: { deleted_at: null },
            include: { project_components: { select: { name: true } } },
          },
          task_assignees: {
            where: { deleted_at: null },
            include: {
              employees_task_assignees_employee_idToemployees: { select: { emp_id: true, name: true } },
            },
          },
          employees_tasks_lead_employee_idToemployees: { select: { emp_id: true, name: true } },
          other_tasks: {
            where: { deleted_at: null },
            select: { task_id: true },
          },
        },
      }),
      this.prisma.projects.findFirst({
        where: { project_id: targetProjectId, deleted_at: null },
        select: {
          project_id: true,
          project_key: true,
          project_name: true,
          project_manager_id: true,
          project_members: { where: { deleted_at: null }, select: { employee_id: true } },
        },
      }),
    ]);

    if (!task || !targetProj) return null;

    const targetMembers = new Set<number>(targetProj.project_members.map((m) => m.employee_id));
    targetMembers.add(targetProj.project_manager_id);

    const counter = await this.prisma.entity_counters.findUnique({
      where: {
        entity_type_counter_key: {
          entity_type: 'PROJECT_ISSUE',
          counter_key: String(targetProjectId),
        },
      },
      select: { last_number: true },
    });
    const nextNum = (counter?.last_number ?? 0) + 1;

    const subIds = task.other_tasks.map((s) => s.task_id);
    const allMovedIds = [task.task_id, ...subIds];

    const [qaEmp, bugs, cfValueRows, recurrenceRow] = await Promise.all([
      task.qa_assignee_id
        ? this.prisma.employees.findUnique({ where: { emp_id: task.qa_assignee_id }, select: { emp_id: true, name: true } })
        : Promise.resolve(null),
      this.prisma.project_bugs.findMany({
        where: { task_id: { in: allMovedIds }, deleted_at: null },
        include: {
          employees_project_bugs_assigned_toToemployees: { select: { emp_id: true, name: true } },
        },
      }),
      this.prisma.task_custom_field_values.findMany({
        where: { task_id: { in: allMovedIds }, deleted_at: null },
        include: {
          field: { select: { field_id: true, name: true, field_type: true } },
          option: { select: { label: true } },
          employee: { select: { name: true } },
        },
        orderBy: { value_id: 'asc' },
      }),
      this.prisma.task_recurrences.findFirst({
        where: { template_task_id: task.task_id, deleted_at: null },
        select: { recurrence_id: true },
      }),
    ]);

    const clearedCfMap = new Map<number, { field_id: number; name: string; parts: string[] }>();
    for (const v of cfValueRows) {
      const entry = clearedCfMap.get(v.field_id) ?? {
        field_id: v.field_id,
        name: v.field.name,
        parts: [],
      };
      const part =
        v.text_value ??
        (v.number_value != null ? String(Number(v.number_value)) : null) ??
        (v.date_value ? v.date_value.toISOString().slice(0, 10) : null) ??
        v.option?.label ??
        v.employee?.name ??
        null;
      if (part) entry.parts.push(part);
      clearedCfMap.set(v.field_id, entry);
    }

    return {
      task_id: task.task_id,
      task_code: task.task_code,
      source_project_id: task.project_id,
      target_project_id: targetProj.project_id,
      target_project_key: targetProj.project_key,
      target_project_name: targetProj.project_name,
      target_project_manager_id: targetProj.project_manager_id,
      next_key_preview: `${targetProj.project_key}-${nextNum}`,
      subtasks_count: subIds.length,
      cleared_sprint_name: task.project_sprints?.sprint_name ?? null,
      cleared_epic_name: task.project_epics ? `${task.project_epics.epic_key} ${task.project_epics.name}` : null,
      cleared_fix_version_name: task.project_versions?.name ?? null,
      cleared_labels: task.task_label_assignments.map((l) => l.project_labels.name),
      cleared_components: task.task_components.map((c) => c.project_components.name),
      cleared_custom_fields: Array.from(clearedCfMap.values()).map((c) => ({
        field_id: c.field_id,
        name: c.name,
        display_value: c.parts.join(', '),
      })),
      has_recurring_rule: Boolean(recurrenceRow),
      cleared_assignees: task.task_assignees
        .filter((a) => !targetMembers.has(a.employee_id))
        .map((a) => a.employees_task_assignees_employee_idToemployees.name),
      cleared_lead_name:
        task.lead_employee_id && !targetMembers.has(task.lead_employee_id)
          ? (task.employees_tasks_lead_employee_idToemployees?.name ?? `Employee #${task.lead_employee_id}`)
          : null,
      cleared_qa_name:
        qaEmp && !targetMembers.has(qaEmp.emp_id) ? qaEmp.name : null,
      moved_bugs: bugs.map((b) => b.bug_code),
      cleared_bug_assignees: bugs
        .filter((b) => b.assigned_to != null && !targetMembers.has(b.assigned_to))
        .map((b) => ({
          bug_code: b.bug_code,
          assignee_name:
            b.employees_project_bugs_assigned_toToemployees?.name ?? `Employee #${b.assigned_to}`,
        })),
    };
  }

  async moveTaskToProject(
    taskId: number,
    input: { target_project_id: number; actor_emp_id: number },
  ) {
    const eventIds: number[] = [];
    const result = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRawUnsafe(`SET LOCAL vernoxy.allow_task_move = 'on'`);

      const src = await tx.tasks.findFirst({
        where: { task_id: taskId, deleted_at: null },
        include: {
          other_tasks: {
            where: { deleted_at: null },
            orderBy: [{ created_at: 'asc' }, { task_id: 'asc' }],
          },
        },
      });
      if (!src || src.project_id == null) {
        throw new TaskNotFoundError(taskId);
      }

      const sourceProjectId = src.project_id;
      const targetProjectId = input.target_project_id;

      const [sourceProj, targetProj] = await Promise.all([
        tx.projects.findUnique({
          where: { project_id: sourceProjectId },
          select: { project_no: true, project_name: true, project_key: true },
        }),
        tx.projects.findUnique({
          where: { project_id: targetProjectId },
          select: {
            project_no: true,
            project_name: true,
            project_key: true,
            project_manager_id: true,
            project_members: { where: { deleted_at: null }, select: { employee_id: true } },
          },
        }),
      ]);
      if (!targetProj) throw new TaskNotFoundError(targetProjectId);

      const targetMembers = new Set<number>(targetProj.project_members.map((m) => m.employee_id));
      targetMembers.add(targetProj.project_manager_id);

      const allTasks = [src, ...src.other_tasks];
      const allTaskIds = allTasks.map((t) => t.task_id);

      // Record sprint scope removal if parent was in an active sprint
      if (src.sprint_id != null) {
        await recordActiveSprintScopeEventTx(tx, {
          sprintId: src.sprint_id,
          taskId: src.task_id,
          parentTaskId: null,
          eventType: 'removed',
          oldPoints: src.story_points != null ? Number(src.story_points) : null,
          actorEmpId: input.actor_emp_id,
        });
      }

      const now = new Date();
      let newParentCode = src.task_code;

      for (const item of allTasks) {
        const oldCode = item.task_code;
        const newCode = await nextProjectIssueKeyTx(tx, targetProjectId);
        if (item.task_id === src.task_id) newParentCode = newCode;

        await tx.tasks.update({
          where: { task_id: item.task_id },
          data: {
            task_code: newCode,
            project_id: targetProjectId,
            sprint_id: null,
            epic_id: null,
            fix_version_id: null,
            lead_employee_id:
              item.lead_employee_id != null && targetMembers.has(item.lead_employee_id)
                ? item.lead_employee_id
                : null,
            qa_assignee_id:
              item.qa_assignee_id != null && targetMembers.has(item.qa_assignee_id)
                ? item.qa_assignee_id
                : null,
            updated_by: input.actor_emp_id,
            updated_at: now,
          },
        });

        await tx.task_key_history.create({
          data: {
            task_id: item.task_id,
            old_task_code: oldCode,
            new_task_code: newCode,
            old_project_id: sourceProjectId,
            new_project_id: targetProjectId,
            moved_by: input.actor_emp_id,
            moved_at: now,
          },
        });
      }

      // Clear project-scoped labels, components, and custom field values
      await tx.task_label_assignments.updateMany({
        where: { task_id: { in: allTaskIds }, deleted_at: null },
        data: { deleted_at: now, deleted_by: input.actor_emp_id },
      });
      await tx.task_components.updateMany({
        where: { task_id: { in: allTaskIds }, deleted_at: null },
        data: { deleted_at: now, deleted_by: input.actor_emp_id },
      });
      const clearedCfRes = await tx.task_custom_field_values.updateMany({
        where: { task_id: { in: allTaskIds }, deleted_at: null },
        data: { deleted_at: now, deleted_by: input.actor_emp_id },
      });
      if (clearedCfRes.count > 0) {
        await tx.activity_logs.create({
          data: {
            entity_type: 'TASK',
            entity_id: src.task_id,
            event: 'updated',
            summary: `Cleared ${clearedCfRes.count} custom field value(s) on move to ${targetProj.project_name}`,
            performed_by: input.actor_emp_id,
            performed_at: now,
          },
        });
      }

      // Move recurring rule if this issue is a template
      const movedRecurrence = await tx.task_recurrences.updateMany({
        where: { template_task_id: src.task_id, deleted_at: null },
        data: { project_id: targetProjectId, updated_by: input.actor_emp_id, updated_at: now },
      });
      if (movedRecurrence.count > 0) {
        await tx.activity_logs.create({
          data: {
            entity_type: 'TASK',
            entity_id: src.task_id,
            event: 'updated',
            summary: `Recurring rule moved with this issue to ${targetProj.project_name}`,
            performed_by: input.actor_emp_id,
            performed_at: now,
          },
        });
      }

      const nonCompletedTaskIds = allTasks
        .filter((t) => t.stage !== 'completed')
        .map((t) => t.task_id);

      // Clear non-member assignees on non-completed tasks (completed tasks lock assignees in DB).
      // Because DB enforces >= 1 active assignee per task, ensure target PM is assigned first if all current assignees would be removed.
      if (nonCompletedTaskIds.length > 0) {
        const targetMemberList = Array.from(targetMembers);
        for (const tId of nonCompletedTaskIds) {
          const remainingCount = await tx.task_assignees.count({
            where: {
              task_id: tId,
              deleted_at: null,
              employee_id: { in: targetMemberList },
            },
          });
          if (remainingCount === 0) {
            await tx.task_assignees.create({
              data: {
                task_id: tId,
                employee_id: targetProj.project_manager_id,
                created_by: input.actor_emp_id,
              },
            });
          }
        }
        await tx.task_assignees.updateMany({
          where: {
            task_id: { in: nonCompletedTaskIds },
            deleted_at: null,
            employee_id: { notIn: targetMemberList },
          },
          data: { deleted_at: now, deleted_by: input.actor_emp_id },
        });
      }

      // Clear non-member watchers (keep admins)
      const adminRows = await tx.employees.findMany({
        where: {
          deleted_at: null,
          roles_employees_role_idToroles: { is_admin: true },
        },
        select: { emp_id: true },
      });
      const keepWatcherIds = new Set<number>([
        ...targetMembers,
        ...adminRows.map((a) => a.emp_id),
      ]);
      await tx.task_watchers.updateMany({
        where: {
          task_id: { in: allTaskIds },
          deleted_at: null,
          employee_id: { notIn: Array.from(keepWatcherIds) },
        },
        data: { deleted_at: now, deleted_by: input.actor_emp_id },
      });

      // Move linked bugs and record bug history
      const linkedBugs = await tx.project_bugs.findMany({
        where: { task_id: { in: allTaskIds }, deleted_at: null },
      });
      for (const bug of linkedBugs) {
        const assigneeCleared = bug.assigned_to != null && !targetMembers.has(bug.assigned_to);
        await tx.project_bugs.update({
          where: { bug_id: bug.bug_id },
          data: {
            project_id: targetProjectId,
            assigned_to: assigneeCleared ? targetProj.project_manager_id : bug.assigned_to,
            // A tester who is not in the new project gives the bug back to whoever reported it
            qa_assignee_id: bug.qa_assignee_id && targetMembers.has(bug.qa_assignee_id) ? bug.qa_assignee_id : null,
            updated_by: input.actor_emp_id,
            updated_at: now,
          },
        });
        await tx.activity_logs.create({
          data: {
            entity_type: 'BUG',
            entity_id: bug.bug_id,
            event: 'moved_project',
            summary: assigneeCleared
              ? `Bug moved from ${sourceProj?.project_name ?? sourceProjectId} to ${targetProj.project_name} with issue ${newParentCode}; assignee reassigned to target project manager (previous assignee not in target project)`
              : `Bug moved from ${sourceProj?.project_name ?? sourceProjectId} to ${targetProj.project_name} with issue ${newParentCode}`,
            details: {
              from_project_id: sourceProjectId,
              to_project_id: targetProjectId,
              assignee_reassigned: assigneeCleared,
              previous_assigned_to: bug.assigned_to,
            },
            performed_by: input.actor_emp_id,
            performed_at: now,
          },
        });
      }

      await tx.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: src.task_id,
          event: 'moved_project',
          summary: `Moved from ${sourceProj?.project_name ?? sourceProjectId} (${src.task_code}) to ${targetProj.project_name} (${newParentCode})`,
          details: {
            old_task_code: src.task_code,
            new_task_code: newParentCode,
            old_project_id: sourceProjectId,
            new_project_id: targetProjectId,
          },
          performed_by: input.actor_emp_id,
          performed_at: now,
        },
      });

      await tx.activity_logs.create({
        data: {
          entity_type: 'PROJECT',
          entity_id: sourceProjectId,
          event: 'task_moved_out',
          summary: `Issue ${src.task_code} ("${src.title}") moved to ${targetProj.project_name} as ${newParentCode}.`,
          performed_by: input.actor_emp_id,
          performed_at: now,
        },
      });

      await tx.activity_logs.create({
        data: {
          entity_type: 'PROJECT',
          entity_id: targetProjectId,
          event: 'task_moved_in',
          summary: `Issue ${newParentCode} ("${src.title}") moved in from ${sourceProj?.project_name ?? sourceProjectId} (${src.task_code}).`,
          performed_by: input.actor_emp_id,
          performed_at: now,
        },
      });

      // Rules of the TARGET project see the moved issue as newly created there.
      await this.enqueueAutomationTx(tx, eventIds, {
        projectId: targetProjectId,
        taskId: src.task_id,
        triggerType: 'issue_created',
        initiatorEmpId: input.actor_emp_id,
        payload: { source: 'moved_in', fromProjectId: sourceProjectId },
      });

      const updatedTask = await this.fetchTaskEntity(src.task_id, tx);
      return {
        task: updatedTask,
        old_task_code: src.task_code,
        new_task_code: newParentCode,
        source_project_id: sourceProjectId,
        target_project_id: targetProjectId,
        moved_subtask_count: src.other_tasks.length,
      };
    }, ISSUE_CREATE_TX);
    this.automationDispatch?.dispatch(eventIds);
    return result;
  }

  async convertTaskHierarchyType(
    taskId: number,
    input: {
      convert_to_subtask: boolean;
      parent_task_id?: number | null;
      issue_type_id?: number | null;
      history_note: string;
      actor_emp_id: number;
    },
  ): Promise<TaskEntity> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.tasks.findFirst({
        where: { task_id: taskId, deleted_at: null },
        select: {
          task_id: true,
          task_code: true,
          parent_task_id: true,
          sprint_id: true,
          epic_id: true,
        },
      });
      if (!existing) throw new TaskNotFoundError(taskId);
      const now = new Date();

      if (input.convert_to_subtask) {
        const parent = await tx.tasks.findFirst({
          where: { task_id: input.parent_task_id!, deleted_at: null },
          select: { task_id: true, task_code: true, sprint_id: true, epic_id: true },
        });
        if (!parent) throw new TaskNotFoundError(input.parent_task_id!);

        await tx.tasks.update({
          where: { task_id: taskId },
          data: {
            parent_task_id: parent.task_id,
            issue_type_id: null,
            sprint_id: parent.sprint_id,
            epic_id: null, // sub-tasks cannot have explicit epic_id per fn_tasks_integrity; inherits from parent in display
            fix_version_id: null,
            updated_by: input.actor_emp_id,
            updated_at: now,
          },
        });

        await tx.tasks.update({
          where: { task_id: parent.task_id },
          data: { has_sub_tasks: true, updated_by: input.actor_emp_id, updated_at: now },
        });

        await tx.activity_logs.create({
          data: {
            entity_type: 'TASK',
            entity_id: taskId,
            event: 'edited',
            summary: input.history_note,
            performed_by: input.actor_emp_id,
            performed_at: now,
          },
        });
        await tx.activity_logs.create({
          data: {
            entity_type: 'TASK',
            entity_id: parent.task_id,
            event: 'edited',
            summary: `Issue ${existing.task_code} was converted into a sub-task of this issue.`,
            performed_by: input.actor_emp_id,
            performed_at: now,
          },
        });
      } else {
        const oldParentId = existing.parent_task_id;
        await tx.tasks.update({
          where: { task_id: taskId },
          data: {
            parent_task_id: null,
            issue_type_id: input.issue_type_id ?? null,
            updated_by: input.actor_emp_id,
            updated_at: now,
          },
        });

        if (oldParentId != null) {
          const remainingSubs = await tx.tasks.count({
            where: { parent_task_id: oldParentId, deleted_at: null },
          });
          await tx.tasks.update({
            where: { task_id: oldParentId },
            data: {
              has_sub_tasks: remainingSubs > 0,
              updated_by: input.actor_emp_id,
              updated_at: now,
            },
          });
          await tx.activity_logs.create({
            data: {
              entity_type: 'TASK',
              entity_id: oldParentId,
              event: 'edited',
              summary: `Sub-task ${existing.task_code} was converted to a top-level issue.`,
              performed_by: input.actor_emp_id,
              performed_at: now,
            },
          });
        }

        await tx.activity_logs.create({
          data: {
            entity_type: 'TASK',
            entity_id: taskId,
            event: 'edited',
            summary: input.history_note,
            performed_by: input.actor_emp_id,
            performed_at: now,
          },
        });
      }

      return this.fetchTaskEntity(taskId, tx);
    });
  }
}

