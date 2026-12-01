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
  ) {}

  private emitCommentEvent(
    event: string,
    taskId: number,
    projectId: number | null,
    payload: Record<string, unknown>,
  ): void {
    const body = {
      task_id: taskId,
      taskId,
      project_id: projectId,
      projectId,
      ...payload,
    };
    if (projectId != null) {
      this.eventsService.emitToProject(projectId, event, body);
    }
    this.eventsService.emitToBoard(event, body);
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
      this.emitCommentEvent('task:comment_added', taskId, result.project_id, {
        comment: result.comment,
      });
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
      this.emitCommentEvent('task:comment_updated', taskId, result.project_id, {
        comment: result.comment,
      });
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
      this.emitCommentEvent('task:comment_deleted', taskId, result.project_id, {
        comment_id: commentId,
      });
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
      this.emitCommentEvent('task:comment_updated', taskId, result.project_id, {
        comment_id: commentId,
        reactions: result.reactions,
      });
      return {
        added: result.added,
        reactions: result.reactions,
      };
    } catch (err) {
      throw mapTaskErrorToHttp(err);
    }
  }
}
