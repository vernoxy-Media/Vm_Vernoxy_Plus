import { Inject, Injectable, Optional } from '@nestjs/common';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { FileStoragePort, STORAGE_TOKENS } from '../../../storage/public-api';
import {
  MentionableEmployee,
  TaskCommentAttachment,
  TaskCommentEntity,
  TaskCommentReactionSummary,
} from '../../domain/entities/task-comment.entity';
import {
  TaskCommentNotFoundError,
  TaskCommentValidationError,
} from '../../domain/errors/task.errors';
import {
  CreateTaskCommentInput,
  TaskCommentRepositoryPort,
  ToggleCommentReactionResult,
  UpdateTaskCommentInput,
} from '../../domain/ports/task-comment.repository.port';
import { nestTaskComments } from '../../domain/services/task-comment-rules';

@Injectable()
export class PrismaTaskCommentRepository implements TaskCommentRepositoryPort {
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

  private summarizeReactions(
    rows: Array<{ employee_id: number; emoji: string }>,
    currentEmpId: number,
  ): TaskCommentReactionSummary[] {
    const groups = new Map<string, number[]>();
    for (const row of rows) {
      const list = groups.get(row.emoji) ?? [];
      if (!list.includes(row.employee_id)) {
        list.push(row.employee_id);
      }
      groups.set(row.emoji, list);
    }

    return Array.from(groups.entries()).map(([emoji, employee_ids]) => ({
      emoji,
      count: employee_ids.length,
      reacted_by_me: employee_ids.includes(currentEmpId),
      employee_ids,
    }));
  }

  private async hydrateComments(
    rows: any[],
    currentEmpId: number,
  ): Promise<TaskCommentEntity[]> {
    if (rows.length === 0) return [];

    const commentIds = rows.map((r) => r.comment_id);
    const mentionIdSet = new Set<number>();
    for (const r of rows) {
      for (const empId of r.mentioned_emp_ids || []) {
        mentionIdSet.add(Number(empId));
      }
    }

    const [attachmentRows, mentionedEmployees] = await Promise.all([
      this.prisma.attachments.findMany({
        where: {
          entity_type: 'TASK_COMMENT',
          entity_id: { in: commentIds },
          deleted_at: null,
        },
        orderBy: [{ display_order: 'asc' }, { attachment_id: 'asc' }],
      }),
      mentionIdSet.size > 0
        ? this.prisma.employees.findMany({
            where: {
              emp_id: { in: Array.from(mentionIdSet) },
              deleted_at: null,
            },
            select: { emp_id: true, name: true },
          })
        : Promise.resolve([]),
    ]);

    const nameById = new Map<number, string>();
    for (const emp of mentionedEmployees) {
      nameById.set(emp.emp_id, emp.name);
    }

    const attachmentsByComment = new Map<number, TaskCommentAttachment[]>();
    for (const att of attachmentRows) {
      const list = attachmentsByComment.get(att.entity_id) ?? [];
      list.push({
        attachment_id: att.attachment_id,
        name: att.file_name,
        mime: att.mime_type,
        size: Number(att.file_size_bytes),
        url: att.file_url,
      });
      attachmentsByComment.set(att.entity_id, list);
    }

    return rows.map((row) => {
      const mentionedIds: number[] = (row.mentioned_emp_ids || []).map(Number);
      const author = row.employees_task_comments_author_emp_idToemployees;
      const isAutomation = row.author_type === 'automation';
      return {
        comment_id: row.comment_id,
        task_id: row.task_id,
        parent_comment_id: row.parent_comment_id ?? null,
        author_emp_id: row.author_emp_id,
        author_name: isAutomation ? 'Automation' : (author?.name ?? 'Unknown'),
        author_avatar: isAutomation ? null : this.signAvatarUrl(author?.profile_picture),
        author_type: isAutomation ? 'automation' : 'employee',
        automation_rule_id: row.automation_rule_id ?? null,
        automation_rule_name: row.automation_rules?.name ?? null,
        body: row.body,
        mentioned_emp_ids: mentionedIds,
        mentioned_employees: mentionedIds
          .map((id) => ({ emp_id: id, name: nameById.get(id) ?? '' }))
          .filter((m) => m.name.length > 0),
        attachments: attachmentsByComment.get(row.comment_id) ?? [],
        reactions: this.summarizeReactions(row.task_comment_reactions || [], currentEmpId),
        is_edited: Boolean(row.is_edited),
        edited_at: row.edited_at ?? null,
        created_at: row.created_at,
        updated_at: row.updated_at ?? null,
        replies: [],
      };
    });
  }

  async listByTaskId(taskId: number, currentEmpId: number): Promise<TaskCommentEntity[]> {
    const rows = await this.prisma.task_comments.findMany({
      where: { task_id: taskId, deleted_at: null },
      include: {
        employees_task_comments_author_emp_idToemployees: {
          select: { emp_id: true, name: true, profile_picture: true },
        },
        automation_rules: {
          select: { name: true },
        },
        task_comment_reactions: {
          where: { deleted_at: null },
          orderBy: { reaction_id: 'asc' },
          select: { employee_id: true, emoji: true },
        },
      },
      orderBy: [{ created_at: 'asc' }, { comment_id: 'asc' }],
    });

    const hydrated = await this.hydrateComments(rows, currentEmpId);
    const activeIds = new Set(hydrated.map((c) => c.comment_id));
    const missingParentIds = Array.from(
      new Set(
        hydrated
          .map((c) => c.parent_comment_id)
          .filter((pid): pid is number => pid != null && !activeIds.has(pid)),
      ),
    );

    if (missingParentIds.length === 0) {
      return nestTaskComments(hydrated);
    }

    const deletedParents = await this.prisma.task_comments.findMany({
      where: {
        task_id: taskId,
        comment_id: { in: missingParentIds },
        deleted_at: { not: null },
        parent_comment_id: null,
      },
      select: {
        comment_id: true,
        task_id: true,
        created_at: true,
      },
    });

    const placeholders: TaskCommentEntity[] = deletedParents.map((p) => ({
      comment_id: p.comment_id,
      task_id: p.task_id,
      parent_comment_id: null,
      author_emp_id: 0,
      author_name: 'Deleted comment',
      author_avatar: null,
      body: 'This comment was deleted',
      mentioned_emp_ids: [],
      mentioned_employees: [],
      attachments: [],
      reactions: [],
      is_edited: false,
      edited_at: null,
      is_deleted: true,
      created_at: p.created_at,
      updated_at: null,
      replies: [],
    }));

    const combined = [...hydrated, ...placeholders].sort(
      (a, b) =>
        new Date(a.created_at).getTime() - new Date(b.created_at).getTime() ||
        a.comment_id - b.comment_id,
    );

    return nestTaskComments(combined);
  }

  async findById(commentId: number, currentEmpId = 0): Promise<TaskCommentEntity | null> {
    const row = await this.prisma.task_comments.findFirst({
      where: { comment_id: commentId, deleted_at: null },
      include: {
        employees_task_comments_author_emp_idToemployees: {
          select: { emp_id: true, name: true, profile_picture: true },
        },
        automation_rules: {
          select: { name: true },
        },
        task_comment_reactions: {
          where: { deleted_at: null },
          orderBy: { reaction_id: 'asc' },
          select: { employee_id: true, emoji: true },
        },
      },
    });
    if (!row) return null;
    const hydrated = await this.hydrateComments([row], currentEmpId);
    return hydrated[0] ?? null;
  }

  async createComment(input: CreateTaskCommentInput): Promise<TaskCommentEntity> {
    const createdId = await this.prisma.$transaction(async (tx) => {
      if (input.attachment_ids.length > 0) {
        const pendingAttachments = await tx.attachments.findMany({
          where: {
            attachment_id: { in: input.attachment_ids },
            entity_type: 'TASK_COMMENT',
            entity_id: 0,
            created_by: input.author_emp_id,
            deleted_at: null,
          },
          select: { attachment_id: true },
        });
        if (pendingAttachments.length !== input.attachment_ids.length) {
          throw new TaskCommentValidationError(
            'One or more attachments are invalid, unavailable, or already attached',
          );
        }
      }

      const created = await tx.task_comments.create({
        data: {
          task_id: input.task_id,
          parent_comment_id: input.parent_comment_id,
          author_emp_id: input.author_emp_id,
          body: input.body,
          mentioned_emp_ids: input.mentioned_emp_ids,
          author_type: input.author_type ?? 'employee',
          automation_rule_id: input.automation_rule_id ?? null,
          created_by: input.author_emp_id,
        },
      });

      if (input.attachment_ids.length > 0) {
        for (let i = 0; i < input.attachment_ids.length; i += 1) {
          await tx.attachments.updateMany({
            where: {
              attachment_id: input.attachment_ids[i],
              entity_type: 'TASK_COMMENT',
              entity_id: 0,
              created_by: input.author_emp_id,
              deleted_at: null,
            },
            data: {
              entity_id: created.comment_id,
              display_order: i + 1,
            },
          });
        }
      }

      await tx.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: input.task_id,
          event: 'comment_added',
          summary: 'Comment added',
          details: {
            comment_id: created.comment_id,
            parent_comment_id: created.parent_comment_id,
            note: input.body.trim().slice(0, 160),
          },
          performed_by: input.author_emp_id,
        },
      });

      return created.comment_id;
    });

    const comment = await this.findById(createdId, input.author_emp_id);
    if (!comment) {
      throw new TaskCommentNotFoundError(createdId);
    }
    return comment;
  }

  async updateComment(
    commentId: number,
    input: UpdateTaskCommentInput,
  ): Promise<TaskCommentEntity> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.task_comments.findFirst({
        where: { comment_id: commentId, deleted_at: null },
        select: { comment_id: true, task_id: true },
      });
      if (!existing) {
        throw new TaskCommentNotFoundError(commentId);
      }

      const now = new Date();
      await tx.task_comments.update({
        where: { comment_id: commentId },
        data: {
          body: input.body,
          mentioned_emp_ids: input.mentioned_emp_ids,
          is_edited: true,
          edited_at: now,
          updated_by: input.actor_emp_id,
        },
      });

      if (input.attachment_ids !== undefined) {
        const currentLinked = await tx.attachments.findMany({
          where: {
            entity_type: 'TASK_COMMENT',
            entity_id: commentId,
            deleted_at: null,
          },
          select: { attachment_id: true },
        });
        const currentIds = new Set(currentLinked.map((a) => a.attachment_id));
        const desiredIds = input.attachment_ids;
        const desiredSet = new Set(desiredIds);

        const toRemove = Array.from(currentIds).filter((id) => !desiredSet.has(id));
        const toAdd = desiredIds.filter((id) => !currentIds.has(id));

        if (toRemove.length > 0) {
          await tx.attachments.updateMany({
            where: {
              attachment_id: { in: toRemove },
              entity_type: 'TASK_COMMENT',
              entity_id: commentId,
              deleted_at: null,
            },
            data: {
              deleted_at: now,
              deleted_by: input.actor_emp_id,
            },
          });
        }

        if (toAdd.length > 0) {
          const validNew = await tx.attachments.findMany({
            where: {
              attachment_id: { in: toAdd },
              entity_type: 'TASK_COMMENT',
              entity_id: 0,
              created_by: input.actor_emp_id,
              deleted_at: null,
            },
            select: { attachment_id: true },
          });
          if (validNew.length !== toAdd.length) {
            throw new TaskCommentValidationError(
              'One or more attachments are invalid, unavailable, or already attached',
            );
          }
          await tx.attachments.updateMany({
            where: {
              attachment_id: { in: toAdd },
              entity_type: 'TASK_COMMENT',
              entity_id: 0,
              created_by: input.actor_emp_id,
              deleted_at: null,
            },
            data: {
              entity_id: commentId,
            },
          });
        }
      }

      await tx.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: existing.task_id,
          event: 'comment_edited',
          summary: 'Comment edited',
          details: { comment_id: commentId },
          performed_by: input.actor_emp_id,
        },
      });
    });

    const updated = await this.findById(commentId, input.actor_emp_id);
    if (!updated) {
      throw new TaskCommentNotFoundError(commentId);
    }
    return updated;
  }

  async softDeleteComment(
    commentId: number,
    actorEmpId: number,
    cascadeReplies: boolean,
  ): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.task_comments.findFirst({
        where: { comment_id: commentId, deleted_at: null },
        select: { comment_id: true, task_id: true },
      });
      if (!existing) {
        throw new TaskCommentNotFoundError(commentId);
      }

      const idsToDelete = [commentId];
      if (cascadeReplies) {
        const childRows = await tx.task_comments.findMany({
          where: { parent_comment_id: commentId, deleted_at: null },
          select: { comment_id: true },
        });
        idsToDelete.push(...childRows.map((c) => c.comment_id));
      }
      const now = new Date();

      await tx.task_comment_reactions.updateMany({
        where: { comment_id: { in: idsToDelete }, deleted_at: null },
        data: { deleted_at: now, deleted_by: actorEmpId, updated_by: actorEmpId },
      });

      await tx.attachments.updateMany({
        where: {
          entity_type: 'TASK_COMMENT',
          entity_id: { in: idsToDelete },
          deleted_at: null,
        },
        data: { deleted_at: now, deleted_by: actorEmpId },
      });

      await tx.task_comments.updateMany({
        where: { comment_id: { in: idsToDelete }, deleted_at: null },
        data: { deleted_at: now, deleted_by: actorEmpId, updated_by: actorEmpId },
      });

      await tx.activity_logs.create({
        data: {
          entity_type: 'TASK',
          entity_id: existing.task_id,
          event: 'comment_deleted',
          summary: 'Comment deleted',
          details: { comment_id: commentId },
          performed_by: actorEmpId,
        },
      });
    });
  }

  async toggleReaction(
    commentId: number,
    employeeId: number,
    emoji: string,
  ): Promise<ToggleCommentReactionResult> {
    const existing = await this.prisma.task_comment_reactions.findFirst({
      where: {
        comment_id: commentId,
        employee_id: employeeId,
        emoji,
        deleted_at: null,
      },
      select: { reaction_id: true },
    });

    let added: boolean;
    if (existing) {
      await this.prisma.task_comment_reactions.updateMany({
        where: { reaction_id: existing.reaction_id, deleted_at: null },
        data: {
          deleted_at: new Date(),
          deleted_by: employeeId,
          updated_by: employeeId,
        },
      });
      added = false;
    } else {
      try {
        await this.prisma.task_comment_reactions.create({
          data: {
            comment_id: commentId,
            employee_id: employeeId,
            emoji,
            created_by: employeeId,
          },
        });
        added = true;
      } catch (err) {
        if ((err as { code?: unknown } | null)?.code === 'P2002') {
          added = true;
        } else {
          throw err;
        }
      }
    }

    const activeReactions = await this.prisma.task_comment_reactions.findMany({
      where: { comment_id: commentId, deleted_at: null },
      orderBy: { reaction_id: 'asc' },
      select: { employee_id: true, emoji: true },
    });

    return {
      added,
      comments_reactions: this.summarizeReactions(activeReactions, employeeId),
    };
  }

  async getTaskViewerContext(taskId: number): Promise<{
    task_id: number;
    project_id: number | null;
    participant_ids: number[];
  } | null> {
    const task = await this.prisma.tasks.findFirst({
      where: { task_id: taskId, deleted_at: null },
      select: {
        task_id: true,
        project_id: true,
        created_by: true,
        lead_employee_id: true,
        qa_assignee_id: true,
        projects: {
          select: {
            project_manager_id: true,
            deleted_at: true,
          },
        },
        task_assignees: {
          where: { deleted_at: null },
          select: { employee_id: true },
        },
        other_tasks: {
          where: { deleted_at: null },
          select: {
            task_assignees: {
              where: { deleted_at: null },
              select: { employee_id: true },
            },
          },
        },
      },
    });
    if (!task) return null;

    const candidateSet = new Set<number>();
    if (task.created_by) candidateSet.add(task.created_by);
    if (task.lead_employee_id) candidateSet.add(task.lead_employee_id);
    if (task.qa_assignee_id) candidateSet.add(task.qa_assignee_id);
    if (task.projects && !task.projects.deleted_at && task.projects.project_manager_id) {
      candidateSet.add(task.projects.project_manager_id);
    }
    for (const a of task.task_assignees) {
      candidateSet.add(a.employee_id);
    }
    for (const sub of task.other_tasks) {
      for (const a of sub.task_assignees) {
        candidateSet.add(a.employee_id);
      }
    }

    const candidateIds = Array.from(candidateSet);
    if (candidateIds.length === 0) {
      return {
        task_id: task.task_id,
        project_id: task.project_id ?? null,
        participant_ids: [],
      };
    }

    const activeParticipants = await this.prisma.employees.findMany({
      where: {
        emp_id: { in: candidateIds },
        status: 'Active',
        deleted_at: null,
      },
      select: { emp_id: true },
    });

    return {
      task_id: task.task_id,
      project_id: task.project_id ?? null,
      participant_ids: activeParticipants.map((e) => e.emp_id),
    };
  }

  async getActiveEmployeesByIds(empIds: number[]): Promise<MentionableEmployee[]> {
    const uniqueIds = Array.from(
      new Set(empIds.filter((id) => Number.isInteger(id) && id > 0)),
    );
    if (uniqueIds.length === 0) return [];

    const rows = await this.prisma.employees.findMany({
      where: {
        emp_id: { in: uniqueIds },
        status: 'Active',
        deleted_at: null,
      },
      select: {
        emp_id: true,
        name: true,
        profile_picture: true,
        roles_employees_role_idToroles: {
          select: { role_name: true },
        },
      },
      orderBy: { name: 'asc' },
    });

    return rows.map((r) => ({
      emp_id: r.emp_id,
      name: r.name,
      role_name: r.roles_employees_role_idToroles?.role_name ?? null,
      profile_picture: this.signAvatarUrl(r.profile_picture),
    }));
  }

  async getEmployeeName(empId: number): Promise<string | null> {
    const emp = await this.prisma.employees.findFirst({
      where: { emp_id: empId, deleted_at: null },
      select: { name: true },
    });
    return emp?.name ?? null;
  }
}
