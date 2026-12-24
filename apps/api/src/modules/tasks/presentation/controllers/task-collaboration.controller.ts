import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import {
  ACCESS_POLICY_TOKEN,
  AccessPolicy,
  JwtAuthGuard,
} from '../../../auth/public-api';
import { EventsService } from '../../../websockets/public-api';
import { AttachTaskLabelUseCase, DetachTaskLabelUseCase, ListVisibleLabelNamesUseCase } from '../../application/use-cases/manage-task-labels.use-case';
import {
  AddTaskWatcherUseCase,
  ListTaskWatchersUseCase,
  ListWatcherCandidatesUseCase,
  RemoveTaskWatcherUseCase,
  UnwatchTaskSelfUseCase,
  WatchTaskSelfUseCase,
} from '../../application/use-cases/manage-task-watchers.use-case';
import {
  CreateTaskLinkUseCase,
  ListTaskLinksUseCase,
  ListTaskLinkTypesUseCase,
  RemoveTaskLinkUseCase,
  SearchLinkableTasksUseCase,
  TaskLinkAudienceTarget,
} from '../../application/use-cases/manage-task-links.use-case';
import { CreateTaskCommentUseCase } from '../../application/use-cases/create-task-comment.use-case';
import { DeleteTaskCommentUseCase } from '../../application/use-cases/delete-task-comment.use-case';
import { GetTaskCommentsUseCase } from '../../application/use-cases/get-task-comments.use-case';
import { GetTaskMentionableUseCase } from '../../application/use-cases/get-task-mentionable.use-case';
import { ToggleCommentReactionUseCase } from '../../application/use-cases/toggle-comment-reaction.use-case';
import { UpdateTaskCommentUseCase } from '../../application/use-cases/update-task-comment.use-case';
import {
  CreateTaskCommentDto,
  TaskCommentResponseDto,
  TaskMentionableEmployeeDto,
  ToggleCommentReactionDto,
  UpdateTaskCommentDto,
} from '../dto/task-comment.dto';
import { AttachTaskLabelDto, TaskLabelDto } from '../dto/task-label.dto';
import { AddTaskWatcherDto, TaskWatcherListResponseDto } from '../dto/task-watcher.dto';
import { CreateTaskLinkDto, SearchTasksQueryDto, TaskLinkTypeDto } from '../dto/task-link.dto';
import { UpdateTaskStoryPointsDto } from '../dto/task-story-points.dto';
import { UpdateTaskStoryPointsUseCase } from '../../application/use-cases/update-task-story-points.use-case';
import { UpdateTaskEstimatesUseCase } from '../../application/use-cases/update-task-estimates.use-case';
import { UpdateTaskIssueTypeDto } from '../dto/task-issue-type.dto';
import { UpdateTaskIssueTypeUseCase } from '../../application/use-cases/update-task-issue-type.use-case';
import { CloneTaskDto, MoveTaskProjectDto } from '../dto/clone-move-task.dto';
import { CloneTaskUseCase } from '../../application/use-cases/clone-task.use-case';
import { MoveTaskProjectUseCase } from '../../application/use-cases/move-task-project.use-case';
import { UpdateTaskEpicDto } from '../dto/task-epic.dto';
import { UpdateTaskEpicUseCase } from '../../application/use-cases/update-task-epic.use-case';
import { ReopenTaskDto } from '../dto/task.dto';
import { ReopenTaskUseCase } from '../../application/use-cases/reopen-task.use-case';
import { GetTaskWorkLogsUseCase } from '../../application/use-cases/get-task-work-logs.use-case';
import {
  CreateTaskWorkLogDto,
  DeleteTaskWorkLogDto,
  ListTaskWorkLogsQueryDto,
  TaskWorkLogsResponseDto,
  UpdateTaskEstimatesDto,
  UpdateTaskWorkLogDto,
} from '../dto/task-work-log.dto';
import { ManageTaskWorkLogsUseCase } from '../../application/use-cases/manage-task-work-logs.use-case';
import { mapTaskErrorToHttp } from '../tasks-error.mapper';

@ApiTags('Tasks')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('tasks')
export class TaskCollaborationController {
  constructor(
    @Inject(ACCESS_POLICY_TOKEN)
    private readonly accessPolicy: AccessPolicy,
    private readonly eventsService: EventsService,
    private readonly getTaskCommentsUseCase: GetTaskCommentsUseCase,
    private readonly getTaskMentionableUseCase: GetTaskMentionableUseCase,
    private readonly createTaskCommentUseCase: CreateTaskCommentUseCase,
    private readonly updateTaskCommentUseCase: UpdateTaskCommentUseCase,
    private readonly deleteTaskCommentUseCase: DeleteTaskCommentUseCase,
    private readonly toggleCommentReactionUseCase: ToggleCommentReactionUseCase,
    private readonly attachTaskLabelUseCase: AttachTaskLabelUseCase,
    private readonly detachTaskLabelUseCase: DetachTaskLabelUseCase,
    private readonly listVisibleLabelNamesUseCase: ListVisibleLabelNamesUseCase,
    private readonly listTaskWatchersUseCase?: ListTaskWatchersUseCase,
    private readonly listWatcherCandidatesUseCase?: ListWatcherCandidatesUseCase,
    private readonly watchTaskSelfUseCase?: WatchTaskSelfUseCase,
    private readonly unwatchTaskSelfUseCase?: UnwatchTaskSelfUseCase,
    private readonly addTaskWatcherUseCase?: AddTaskWatcherUseCase,
    private readonly removeTaskWatcherUseCase?: RemoveTaskWatcherUseCase,
    private readonly listTaskLinkTypesUseCase?: ListTaskLinkTypesUseCase,
    private readonly searchLinkableTasksUseCase?: SearchLinkableTasksUseCase,
    private readonly listTaskLinksUseCase?: ListTaskLinksUseCase,
    private readonly createTaskLinkUseCase?: CreateTaskLinkUseCase,
    private readonly removeTaskLinkUseCase?: RemoveTaskLinkUseCase,
    private readonly updateTaskStoryPointsUseCase?: UpdateTaskStoryPointsUseCase,
    private readonly updateTaskIssueTypeUseCase?: UpdateTaskIssueTypeUseCase,
    private readonly updateTaskEpicUseCase?: UpdateTaskEpicUseCase,
    private readonly reopenTaskUseCase?: ReopenTaskUseCase,
    private readonly getTaskWorkLogsUseCase?: GetTaskWorkLogsUseCase,
    private readonly updateTaskEstimatesUseCase?: UpdateTaskEstimatesUseCase,
    private readonly manageTaskWorkLogsUseCase?: ManageTaskWorkLogsUseCase,
    private readonly cloneTaskUseCase?: CloneTaskUseCase,
    private readonly moveTaskProjectUseCase?: MoveTaskProjectUseCase,
  ) {}

  private emitCommentEvent(
    event: string,
    taskId: number,
    commentId: number,
    projectId: number | null,
    viewerEmpIds: number[],
  ): void {
    const payload = {
      task_id: taskId,
      comment_id: commentId,
      project_id: projectId,
    };
    if (projectId != null) {
      this.eventsService.emitToProject(projectId, event, payload);
    }
    if (viewerEmpIds.length > 0) {
      this.eventsService.emitToUsers(viewerEmpIds, event, payload);
    }
  }

  private emitTaskLabelEvent(
    taskId: number,
    projectId: number,
    viewerEmpIds: number[],
  ): void {
    const payload = {
      task_id: taskId,
      project_id: projectId,
    };
    this.eventsService.emitToProject(projectId, 'task:labels_updated', payload);
    if (viewerEmpIds.length > 0) {
      this.eventsService.emitToUsers(viewerEmpIds, 'task:labels_updated', payload);
    }
  }

  private emitWatcherEvent(
    taskId: number,
    projectId: number | null,
    viewerEmpIds: number[],
  ): void {
    const payload = {
      task_id: taskId,
      project_id: projectId,
    };
    if (projectId != null) {
      this.eventsService.emitToProject(projectId, 'task:watchers-changed', payload);
    }
    if (viewerEmpIds.length > 0) {
      this.eventsService.emitToUsers(viewerEmpIds, 'task:watchers-changed', payload);
    }
  }

  private emitLinkEvents(audiences: TaskLinkAudienceTarget[]): void {
    for (const aud of audiences) {
      const payload = {
        task_id: aud.task_id,
        project_id: aud.project_id,
      };
      if (aud.project_id != null) {
        this.eventsService.emitToProject(aud.project_id, 'task:links-changed', payload);
      }
      if (aud.viewer_emp_ids.length > 0) {
        this.eventsService.emitToUsers(aud.viewer_emp_ids, 'task:links-changed', payload);
      }
    }
  }

  @Get('link-types')
  @ApiOperation({ summary: 'List active task link types (with outward and inward labels)' })
  @ApiResponse({ status: 200, type: [TaskLinkTypeDto] })
  async getLinkTypes() {
    try {
      return await this.listTaskLinkTypesUseCase!.execute();
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get('search')
  @ApiOperation({ summary: 'Search visible issues by key or title (max 20)' })
  async searchTasks(@Query() query: SearchTasksQueryDto, @Req() req: Request) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      return await this.searchLinkableTasksUseCase!.execute({
        query: query.q,
        projectId: query.project_id ?? null,
        excludeId: query.exclude_id ?? null,
        actorEmpId: empId,
        isAdmin,
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get('labels/options')
  @ApiOperation({ summary: 'List active label names visible to the signed-in user for cross-project filtering' })
  @ApiResponse({ status: 200, type: [String] })
  async getVisibleLabelOptions(@Req() req: Request) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      return await this.listVisibleLabelNamesUseCase.execute(empId, isAdmin);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get(':id/links')
  @ApiOperation({ summary: 'List issue links on a task grouped by direction label' })
  async getLinks(@Param('id', ParseIntPipe) taskId: number, @Req() req: Request) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      return await this.listTaskLinksUseCase!.execute(taskId, empId, isAdmin);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post(':id/links')
  @ApiOperation({ summary: 'Create an issue link between two visible tasks (edit access required on source task)' })
  async createLink(
    @Param('id', ParseIntPipe) taskId: number,
    @Body() dto: CreateTaskLinkDto,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const res = await this.createTaskLinkUseCase!.execute({
        taskId,
        targetTaskId: dto.target_task_id,
        linkTypeId: dto.link_type_id,
        direction: dto.direction ?? 'outward',
        actorEmpId: empId,
        isAdmin,
      });
      this.emitLinkEvents(res.audiences);
      return { groups: res.groups, can_manage: res.can_manage };
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Delete(':id/links/:linkId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft-delete an issue link (writes history on both tasks)' })
  async removeLink(
    @Param('id', ParseIntPipe) taskId: number,
    @Param('linkId', ParseIntPipe) linkId: number,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const res = await this.removeTaskLinkUseCase!.execute({
        taskId,
        linkId,
        actorEmpId: empId,
        isAdmin,
      });
      this.emitLinkEvents(res.audiences);
      return { groups: res.groups, can_manage: res.can_manage };
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get(':id/watchers')
  @ApiOperation({ summary: 'List watchers on a task and whether the current user is watching' })
  @ApiResponse({ status: 200, type: TaskWatcherListResponseDto })
  async getWatchers(@Param('id', ParseIntPipe) taskId: number, @Req() req: Request) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      return await this.listTaskWatchersUseCase!.execute(taskId, empId, isAdmin);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get(':id/watchers/candidates')
  @ApiOperation({ summary: 'List employees eligible to be added as watchers (PM/Admin only)' })
  @ApiResponse({ status: 200, type: [TaskMentionableEmployeeDto] })
  async getWatcherCandidates(@Param('id', ParseIntPipe) taskId: number, @Req() req: Request) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      return await this.listWatcherCandidatesUseCase!.execute(taskId, empId, isAdmin);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post(':id/watchers/me')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Watch a task (idempotent)' })
  @ApiResponse({ status: 200, type: TaskWatcherListResponseDto })
  async watchSelf(@Param('id', ParseIntPipe) taskId: number, @Req() req: Request) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const res = await this.watchTaskSelfUseCase!.execute(taskId, empId, isAdmin);
      this.emitWatcherEvent(taskId, res.project_id, res.viewer_emp_ids);
      return { watchers: res.watchers, is_watching: res.is_watching, can_manage: res.can_manage };
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Delete(':id/watchers/me')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Stop watching a task (idempotent)' })
  @ApiResponse({ status: 200, type: TaskWatcherListResponseDto })
  async unwatchSelf(@Param('id', ParseIntPipe) taskId: number, @Req() req: Request) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const res = await this.unwatchTaskSelfUseCase!.execute(taskId, empId, isAdmin);
      this.emitWatcherEvent(taskId, res.project_id, res.viewer_emp_ids);
      return { watchers: res.watchers, is_watching: res.is_watching, can_manage: res.can_manage };
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post(':id/watchers')
  @ApiOperation({ summary: 'Add another employee as a watcher (PM or Admin only)' })
  @ApiResponse({ status: 201, type: TaskWatcherListResponseDto })
  async addWatcher(
    @Param('id', ParseIntPipe) taskId: number,
    @Body() dto: AddTaskWatcherDto,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const res = await this.addTaskWatcherUseCase!.execute({
        taskId,
        employeeId: dto.employee_id,
        actorEmpId: empId,
        isAdmin,
      });
      this.emitWatcherEvent(taskId, res.project_id, res.viewer_emp_ids);
      return { watchers: res.watchers, is_watching: res.is_watching, can_manage: res.can_manage };
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Delete(':id/watchers/:employeeId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Remove a watcher from a task (PM or Admin only)' })
  @ApiResponse({ status: 200, type: TaskWatcherListResponseDto })
  async removeWatcher(
    @Param('id', ParseIntPipe) taskId: number,
    @Param('employeeId', ParseIntPipe) employeeId: number,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const res = await this.removeTaskWatcherUseCase!.execute({
        taskId,
        employeeId,
        actorEmpId: empId,
        isAdmin,
      });
      this.emitWatcherEvent(taskId, res.project_id, res.viewer_emp_ids);
      return { watchers: res.watchers, is_watching: res.is_watching, can_manage: res.can_manage };
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Patch(':id/story-points')
  @ApiOperation({
    summary: 'Set or clear the story point estimate (Admin, project PM, assignees, lead or QA of the task)',
  })
  @ApiResponse({ status: 200, description: 'The updated task' })
  async updateStoryPoints(
    @Param('id', ParseIntPipe) taskId: number,
    @Body() dto: UpdateTaskStoryPointsDto,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const task = await this.updateTaskStoryPointsUseCase!.execute({
        taskId,
        storyPoints: dto.story_points,
        actorEmpId: empId,
        isAdmin,
      });
      // Same events as editing a task from Task Management, so open boards and sprint totals refresh
      this.eventsService.emitToBoard('task:updated', task);
      if (task.project_id) this.eventsService.emitToProject(task.project_id, 'task:updated', task);
      return task;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Patch(':id/estimates')
  @ApiOperation({
    summary: 'Update task Original, Remaining, and/or QA estimates (with sub-task rollup & permissions)',
  })
  @ApiResponse({ status: 200, description: 'The updated task' })
  async updateEstimates(
    @Param('id', ParseIntPipe) taskId: number,
    @Body() dto: UpdateTaskEstimatesDto,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const result = await this.updateTaskEstimatesUseCase!.execute({
        taskId,
        allocated_minutes: dto.allocated_minutes,
        allocated_duration: dto.allocated_duration,
        remaining_estimate_minutes: dto.remaining_estimate_minutes,
        remaining_duration: dto.remaining_duration,
        qa_estimate_minutes: dto.qa_estimate_minutes,
        qa_duration: dto.qa_duration,
        actorEmpId: empId,
        isAdmin,
      });
      this.eventsService.emitToBoard('task:updated', result.task);
      if (result.task.project_id) {
        this.eventsService.emitToProject(result.task.project_id, 'task:updated', result.task);
      }
      if (result.updatedParent) {
        this.eventsService.emitToBoard('task:updated', result.updatedParent);
        if (result.updatedParent.project_id) {
          this.eventsService.emitToProject(
            result.updatedParent.project_id,
            'task:updated',
            result.updatedParent,
          );
        }
      }
      return result.task;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Patch(':id/issue-type')
  @ApiOperation({
    summary: 'Change issue type of a top-level task (Admin, project PM, assignees, lead or QA of the task)',
  })
  @ApiResponse({ status: 200, description: 'The updated task' })
  async updateIssueType(
    @Param('id', ParseIntPipe) taskId: number,
    @Body() dto: UpdateTaskIssueTypeDto,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const task = await this.updateTaskIssueTypeUseCase!.execute({
        taskId,
        issueTypeId: dto.issue_type_id,
        convertToSubtask: dto.convert_to_subtask,
        parentTaskId: dto.parent_task_id,
        actorEmpId: empId,
        isAdmin,
      });
      this.eventsService.emitToBoard('task:updated', task);
      if (task.project_id) this.eventsService.emitToProject(task.project_id, 'task:updated', task);
      return task;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post(':id/clone')
  @ApiOperation({ summary: 'Clone an issue in the same project (Admin or project PM)' })
  @ApiResponse({ status: 201, description: 'The cloned issue' })
  async cloneTask(
    @Param('id', ParseIntPipe) taskId: number,
    @Body() dto: CloneTaskDto,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const cloned = await this.cloneTaskUseCase!.execute({
        taskId,
        title: dto.title,
        includeSubtasks: dto.include_subtasks,
        includeLinks: dto.include_links,
        includeLabelsComponents: dto.include_labels_components,
        actorEmpId: empId,
        isAdmin,
      });
      this.eventsService.emitToBoard('task:created', cloned);
      if (cloned.project_id) this.eventsService.emitToProject(cloned.project_id, 'task:created', cloned);
      return cloned;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get(':id/move-preview')
  @ApiOperation({ summary: 'Preview moving an issue to another project (PM or Admin of both projects)' })
  async previewMoveProject(
    @Param('id', ParseIntPipe) taskId: number,
    @Query('targetProjectId', ParseIntPipe) targetProjectId: number,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      return await this.moveTaskProjectUseCase!.getPreview({
        taskId,
        targetProjectId,
        actorEmpId: empId,
        isAdmin,
      });
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post(':id/move-project')
  @ApiOperation({ summary: 'Move an issue and its sub-tasks to another project (PM or Admin of both projects)' })
  async moveToProject(
    @Param('id', ParseIntPipe) taskId: number,
    @Body() dto: MoveTaskProjectDto,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const result = await this.moveTaskProjectUseCase!.execute({
        taskId,
        targetProjectId: dto.target_project_id,
        actorEmpId: empId,
        isAdmin,
      });
      this.eventsService.emitToBoard('task:updated', result.task);
      this.eventsService.emitToProject(result.source_project_id, 'task:updated', {
        task_id: result.task.task_id,
        project_id: result.source_project_id,
      });
      this.eventsService.emitToProject(result.target_project_id, 'task:updated', result.task);
      return result;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Patch(':id/epic')
  @ApiOperation({
    summary: 'Assign or clear epic on a top-level project task (Admin, project PM, assignees, lead or QA)',
  })
  @ApiResponse({ status: 200, description: 'The updated task' })
  async updateEpic(
    @Param('id', ParseIntPipe) taskId: number,
    @Body() dto: UpdateTaskEpicDto,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const task = await this.updateTaskEpicUseCase!.execute({
        taskId,
        epicId: dto.epic_id,
        actorEmpId: empId,
        isAdmin,
      });
      this.eventsService.emitToBoard('task:updated', task);
      if (task.project_id) {
        this.eventsService.emitToProject(task.project_id, 'task:updated', task);
        this.eventsService.emitToProject(task.project_id, 'project:epics_updated', {
          project_id: task.project_id,
        });
      }
      return task;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post(':id/reopen')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reopen a completed task (Reporter, Project Manager, or Admin)' })
  @ApiResponse({ status: 200, description: 'The reopened task' })
  async reopenTask(
    @Param('id', ParseIntPipe) taskId: number,
    @Body() dto: ReopenTaskDto,
    @Req() req: Request,
  ) {
    try {
      const user = req.user!;
      const empId = user.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const res = await this.reopenTaskUseCase!.execute({
        taskId,
        reason: dto.reason,
        actorEmpId: empId,
        actorName: (user as any).name || 'Employee',
        isAdmin,
      });

      this.eventsService.emitToBoard('task:stage_changed', res.task);
      this.eventsService.emitToBoard('task:updated', res.task);
      if (res.task.project_id) {
        this.eventsService.emitToProject(res.task.project_id, 'task:stage_changed', res.task);
        this.eventsService.emitToProject(res.task.project_id, 'task:updated', res.task);
      }

      if (res.reopenedParent) {
        this.eventsService.emitToBoard('task:stage_changed', res.reopenedParent);
        this.eventsService.emitToBoard('task:updated', res.reopenedParent);
        if (res.reopenedParent.project_id) {
          this.eventsService.emitToProject(
            res.reopenedParent.project_id,
            'task:stage_changed',
            res.reopenedParent,
          );
          this.eventsService.emitToProject(
            res.reopenedParent.project_id,
            'task:updated',
            res.reopenedParent,
          );
        }
      }

      return res.task;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post(':id/labels')
  @ApiOperation({ summary: 'Attach a project label to a project task' })
  @ApiResponse({ status: 201, type: [TaskLabelDto] })
  async attachLabel(
    @Param('id', ParseIntPipe) taskId: number,
    @Body() dto: AttachTaskLabelDto,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const result = await this.attachTaskLabelUseCase.execute({
        taskId,
        labelId: dto.label_id,
        actorEmpId: empId,
        isAdmin,
      });
      this.emitTaskLabelEvent(taskId, result.project_id, result.viewer_emp_ids);
      return result.labels;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Delete(':id/labels/:labelId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Detach a project label from a project task' })
  @ApiResponse({ status: 200, type: [TaskLabelDto] })
  async detachLabel(
    @Param('id', ParseIntPipe) taskId: number,
    @Param('labelId', ParseIntPipe) labelId: number,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const result = await this.detachTaskLabelUseCase.execute({
        taskId,
        labelId,
        actorEmpId: empId,
        isAdmin,
      });
      this.emitTaskLabelEvent(taskId, result.project_id, result.viewer_emp_ids);
      return result.labels;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get(':id/mentionable')
  @ApiOperation({ summary: 'List employees who can be @mentioned on a task' })
  @ApiResponse({ status: 200, type: [TaskMentionableEmployeeDto] })
  async getMentionable(
    @Param('id', ParseIntPipe) taskId: number,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      return await this.getTaskMentionableUseCase.execute(taskId, empId, isAdmin);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get(':id/comments')
  @ApiOperation({ summary: 'List comments and 1-level replies on a task or sub-task' })
  @ApiResponse({ status: 200, type: [TaskCommentResponseDto] })
  async getComments(
    @Param('id', ParseIntPipe) taskId: number,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      return await this.getTaskCommentsUseCase.execute(taskId, empId, isAdmin);
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post(':id/comments')
  @ApiOperation({ summary: 'Create a comment or 1-level reply on a task or sub-task' })
  @ApiResponse({ status: 201, type: TaskCommentResponseDto })
  async createComment(
    @Param('id', ParseIntPipe) taskId: number,
    @Body() dto: CreateTaskCommentDto,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const result = await this.createTaskCommentUseCase.execute({
        taskId,
        parent_comment_id: dto.parent_comment_id ?? null,
        body: dto.body,
        mentioned_emp_ids: dto.mentioned_emp_ids,
        attachment_ids: dto.attachment_ids,
        actor_emp_id: empId,
        is_admin: isAdmin,
      });
      this.emitCommentEvent(
        'task:comment_added',
        taskId,
        result.comment.comment_id,
        result.project_id,
        result.viewer_emp_ids,
      );
      return result.comment;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Patch(':id/comments/:commentId')
  @ApiOperation({ summary: 'Edit your own comment on a task' })
  @ApiResponse({ status: 200, type: TaskCommentResponseDto })
  async updateComment(
    @Param('id', ParseIntPipe) taskId: number,
    @Param('commentId', ParseIntPipe) commentId: number,
    @Body() dto: UpdateTaskCommentDto,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const result = await this.updateTaskCommentUseCase.execute({
        taskId,
        commentId,
        body: dto.body,
        mentioned_emp_ids: dto.mentioned_emp_ids,
        attachment_ids: dto.attachment_ids,
        actor_emp_id: empId,
        is_admin: isAdmin,
      });
      this.emitCommentEvent(
        'task:comment_updated',
        taskId,
        result.comment.comment_id,
        result.project_id,
        result.viewer_emp_ids,
      );
      return result.comment;
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Delete(':id/comments/:commentId')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Soft-delete a task comment (author or admin)' })
  async deleteComment(
    @Param('id', ParseIntPipe) taskId: number,
    @Param('commentId', ParseIntPipe) commentId: number,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const result = await this.deleteTaskCommentUseCase.execute(
        taskId,
        commentId,
        empId,
        isAdmin,
      );
      this.emitCommentEvent(
        'task:comment_deleted',
        taskId,
        commentId,
        result.project_id,
        result.viewer_emp_ids,
      );
      return { deleted: true, comment_id: commentId };
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post(':id/comments/:commentId/reactions')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Toggle an emoji reaction on a task comment' })
  async toggleReaction(
    @Param('id', ParseIntPipe) taskId: number,
    @Param('commentId', ParseIntPipe) commentId: number,
    @Body() dto: ToggleCommentReactionDto,
    @Req() req: Request,
  ) {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      const result = await this.toggleCommentReactionUseCase.execute({
        taskId,
        commentId,
        emoji: dto.emoji,
        actor_emp_id: empId,
        is_admin: isAdmin,
      });
      this.emitCommentEvent(
        'task:comment_updated',
        taskId,
        commentId,
        result.project_id,
        result.viewer_emp_ids,
      );
      return {
        added: result.added,
        reactions: result.reactions,
      };
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Get(':id/work-logs')
  @ApiOperation({ summary: 'List task work logs from task_work_logs table (newest first)' })
  @ApiResponse({ status: 200, type: TaskWorkLogsResponseDto })
  async listWorkLogs(
    @Param('id', ParseIntPipe) taskId: number,
    @Query() query: ListTaskWorkLogsQueryDto,
    @Req() req: Request,
  ): Promise<TaskWorkLogsResponseDto> {
    try {
      const empId = req.user!.emp_id;
      const isAdmin = await this.accessPolicy.canManageTasks(empId);
      return await this.getTaskWorkLogsUseCase!.execute(
        taskId,
        empId,
        isAdmin,
        Boolean(query.include_subtasks),
      );
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Post(':id/work-logs')
  @ApiOperation({ summary: 'Log work on a task (Jira "Log work"): the caller\'s own time' })
  @ApiResponse({ status: 201, description: 'The created log id and the updated task' })
  async createWorkLog(
    @Param('id', ParseIntPipe) taskId: number,
    @Body() dto: CreateTaskWorkLogDto,
    @Req() req: Request,
  ) {
    try {
      const actor = await this.workLogActor(req);
      const result = await this.manageTaskWorkLogsUseCase!.create({
        ...actor,
        taskId,
        duration: dto.duration ?? dto.duration_minutes ?? '',
        started_at: dto.started_at,
        category: dto.category,
        description: dto.description,
        reason: dto.reason,
        ...remainingOf(dto),
      });
      this.emitWorkLogChange(result.task);
      return { work_log_id: result.work_log_id, task: result.task };
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Patch(':id/work-logs/:logId')
  @ApiOperation({ summary: 'Edit a work log (author, project PM or Admin)' })
  async updateWorkLog(
    @Param('id', ParseIntPipe) taskId: number,
    @Param('logId', ParseIntPipe) workLogId: number,
    @Body() dto: UpdateTaskWorkLogDto,
    @Req() req: Request,
  ) {
    try {
      const actor = await this.workLogActor(req);
      const result = await this.manageTaskWorkLogsUseCase!.update({
        ...actor,
        taskId,
        workLogId,
        duration: dto.duration ?? dto.duration_minutes,
        started_at: dto.started_at,
        category: dto.category,
        description: dto.description,
        reason: dto.reason,
        ...remainingOf(dto),
      });
      this.emitWorkLogChange(result.task);
      return { work_log_id: result.work_log_id, task: result.task };
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  @Delete(':id/work-logs/:logId')
  @ApiOperation({ summary: 'Delete a work log (soft delete; author, project PM or Admin)' })
  async deleteWorkLog(
    @Param('id', ParseIntPipe) taskId: number,
    @Param('logId', ParseIntPipe) workLogId: number,
    @Query() dto: DeleteTaskWorkLogDto,
    @Req() req: Request,
  ) {
    try {
      const actor = await this.workLogActor(req);
      const result = await this.manageTaskWorkLogsUseCase!.remove({
        ...actor,
        taskId,
        workLogId,
        reason: dto.reason,
        ...remainingOf(dto),
      });
      this.emitWorkLogChange(result.task);
      return { work_log_id: result.work_log_id, task: result.task };
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }

  private async workLogActor(req: Request) {
    const empId = req.user!.emp_id;
    return {
      actorEmpId: empId,
      actorName: (req.user as { name?: string } | undefined)?.name ?? 'Someone',
      isAdmin: await this.accessPolicy.canManageTasks(empId),
    };
  }

  private emitWorkLogChange(task: { task_id: number; project_id?: number | null } | null | undefined): void {
    if (!task) return;
    this.eventsService.emitToBoard('task:updated', task);
    this.eventsService.emitToBoard('task:work_log_updated', { task_id: task.task_id });
    if (task.project_id) {
      this.eventsService.emitToProject(task.project_id, 'task:updated', task);
      this.eventsService.emitToProject(task.project_id, 'task:work_log_updated', { task_id: task.task_id });
    }
  }
}

/** remaining_minutes (number) is accepted too; the use case parses one duration string. */
function remainingOf(dto: { remaining_mode?: 'auto' | 'leave' | 'set'; remaining_duration?: string; remaining_minutes?: number }) {
  return {
    remaining_mode: dto.remaining_mode,
    remaining_duration: dto.remaining_duration ?? (dto.remaining_minutes != null ? `${dto.remaining_minutes}m` : undefined),
  };
}
