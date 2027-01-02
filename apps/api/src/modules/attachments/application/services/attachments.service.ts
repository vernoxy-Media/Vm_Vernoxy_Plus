import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ForbiddenException,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { Readable } from 'stream';
import * as path from 'path';
import * as fs from 'fs';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { isQaRoleName } from '../../../../core/utils/qa-role';
import { CreateAttachmentDto } from '../../presentation/dto/attachment.dto';
import { AttachmentFileStore, CLOUD_URL_PREFIX } from './attachment-file-store';
import { findStoredFile } from './storage-root';

export const MAX_ISSUE_ATTACHMENTS = 20;
export const MAX_ISSUE_FILE_BYTES = 25 * 1024 * 1024;

const ALLOWED_MIME_PREFIXES = ['image/', 'video/', 'audio/', 'text/'];
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/zip',
  'application/x-zip-compressed',
  'application/json',
  'application/msword',
  'application/vnd.ms-excel',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
]);
const BLOCKED_MIME_TYPES = new Set(['image/svg+xml', 'text/html']);

export function isAllowedIssueAttachmentMime(mime: string | null | undefined): boolean {
  const clean = (mime ?? '').toLowerCase().split(';')[0].trim();
  if (!clean || BLOCKED_MIME_TYPES.has(clean)) return false;
  return ALLOWED_MIME_PREFIXES.some((p) => clean.startsWith(p)) || ALLOWED_MIME_TYPES.has(clean);
}

@Injectable()
export class AttachmentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly store: AttachmentFileStore,
  ) {}

  // ---------------------------------------------------------------------------
  // 1. GET ATTACHMENTS
  // ---------------------------------------------------------------------------

  async getAttachments(entityType: string, entityId: number) {
    const records = await this.prisma.attachments.findMany({
      where: {
        entity_type: entityType.toUpperCase(),
        entity_id: entityId,
        deleted_at: null,
      },
      include: {
        employees_attachments_created_byToemployees: {
          select: {
            emp_id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: [{ display_order: 'asc' }, { attachment_id: 'asc' }],
    });

    return records.map((r) => ({
      attachment_id: r.attachment_id,
      entity_type: r.entity_type,
      entity_id: r.entity_id,
      file_name: r.file_name,
      file_url: r.file_url,
      file_size_bytes: Number(r.file_size_bytes),
      mime_type: r.mime_type,
      display_order: r.display_order,
      created_at: r.created_at,
      created_by: r.created_by,
      created_by_name: r.employees_attachments_created_byToemployees?.name || null,
    }));
  }

  async getAttachmentById(attachmentId: number) {
    const record = await this.prisma.attachments.findFirst({
      where: { attachment_id: attachmentId, deleted_at: null },
      include: {
        employees_attachments_created_byToemployees: {
          select: {
            emp_id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!record) {
      throw new NotFoundException(`Attachment #${attachmentId} not found`);
    }

    return {
      attachment_id: record.attachment_id,
      entity_type: record.entity_type,
      entity_id: record.entity_id,
      file_name: record.file_name,
      file_url: record.file_url,
      file_size_bytes: Number(record.file_size_bytes),
      mime_type: record.mime_type,
      display_order: record.display_order,
      created_at: record.created_at,
      created_by: record.created_by,
      created_by_name: record.employees_attachments_created_byToemployees?.name || null,
    };
  }

  // ---------------------------------------------------------------------------
  // 2. CREATE / REGISTER ATTACHMENT
  // ---------------------------------------------------------------------------

  async createAttachment(dto: CreateAttachmentDto, userId: number) {
    const entityType = dto.entity_type.trim().toUpperCase();

    const created = await this.prisma.attachments.create({
      data: {
        entity_type: entityType,
        entity_id: dto.entity_id ?? 0,
        file_name: dto.file_name.trim(),
        file_url: dto.file_url.trim(),
        file_size_bytes: BigInt(dto.file_size_bytes),
        mime_type: dto.mime_type.trim().toLowerCase(),
        display_order: dto.display_order ?? 1,
        created_by: userId,
      },
    });

    return {
      ...created,
      file_size_bytes: Number(created.file_size_bytes),
    };
  }

  async createMultipleAttachments(dtos: CreateAttachmentDto[], userId: number) {
    const results = [];
    for (const dto of dtos) {
      const item = await this.createAttachment(dto, userId);
      results.push(item);
    }
    return results;
  }

  // ---------------------------------------------------------------------------
  // 3. PHYSICAL FILE UPLOAD & ATTACHMENT CREATION
  // ---------------------------------------------------------------------------

  async uploadAttachment(
    entityType: string,
    entityId: number,
    file: { originalname: string; mimetype: string; size: number; buffer: Buffer },
    userId: number,
    displayOrder?: number,
  ) {
    const normalizedType = entityType.trim().toUpperCase();

    // Cloudinary on a host that wipes its disk (Render), the local storage folder otherwise
    const fileUrl = await this.store.save(normalizedType, entityId, file.originalname, file.buffer);

    return this.createAttachment(
      {
        entity_type: normalizedType,
        entity_id: entityId,
        file_name: file.originalname,
        file_url: fileUrl,
        file_size_bytes: file.size,
        mime_type: file.mimetype,
        display_order: displayOrder ?? 1,
      },
      userId,
    );
  }

  // ---------------------------------------------------------------------------
  // 4. REORDER ATTACHMENTS
  // ---------------------------------------------------------------------------

  async reorderAttachments(
    entityType: string,
    entityId: number,
    orderedIds: number[],
    userId: number,
  ) {
    const normalizedType = entityType.trim().toUpperCase();

    const existing = await this.prisma.attachments.findMany({
      where: {
        entity_type: normalizedType,
        entity_id: entityId,
        deleted_at: null,
      },
      select: { attachment_id: true },
    });

    const validIdSet = new Set(existing.map((e) => e.attachment_id));

    // Update each in order
    let order = 1;
    for (const id of orderedIds) {
      if (validIdSet.has(id)) {
        await this.prisma.attachments.update({
          where: { attachment_id: id },
          data: { display_order: order++ },
        });
      }
    }

    return this.getAttachments(normalizedType, entityId);
  }

  // ---------------------------------------------------------------------------
  // 5. SOFT DELETE
  // ---------------------------------------------------------------------------

  async softDeleteAttachment(attachmentId: number, userId: number) {
    const existing = await this.prisma.attachments.findFirst({
      where: { attachment_id: attachmentId, deleted_at: null },
    });

    if (!existing) {
      throw new NotFoundException(`Attachment #${attachmentId} not found`);
    }

    return this.prisma.attachments.update({
      where: { attachment_id: attachmentId },
      data: {
        deleted_at: new Date(),
        deleted_by: userId,
      },
    });
  }

  async softDeleteEntityAttachments(entityType: string, entityId: number, userId: number) {
    return this.prisma.attachments.updateMany({
      where: {
        entity_type: entityType.trim().toUpperCase(),
        entity_id: entityId,
        deleted_at: null,
      },
      data: {
        deleted_at: new Date(),
        deleted_by: userId,
      },
    });
  }

  // ---------------------------------------------------------------------------
  // 6. ISSUE ATTACHMENT POLICY, VALIDATION & STREAMING
  // ---------------------------------------------------------------------------

  private async isAdmin(empId: number): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<Array<{ ok: boolean }>>`
      SELECT EXISTS (
        SELECT 1 FROM employees e JOIN roles r ON r.role_id = e.role_id
        WHERE e.emp_id = ${empId} AND r.is_admin = true AND e.status = 'Active' AND e.deleted_at IS NULL
      ) AS ok;
    `;
    return Boolean(rows[0]?.ok);
  }

  async assertCanAccessEntity(
    entityType: string,
    entityId: number,
    actorEmpId: number,
  ): Promise<void> {
    const norm = entityType.trim().toUpperCase();
    if (norm === 'ATTENDANCE_REGULARIZATION') {
      // A proof can be a medical note: only the employee, whoever approves the request and administrators
      const request = await this.prisma.attendance_corrections.findFirst({
        where: { correction_id: entityId, deleted_at: null },
        select: { emp_id: true, attendance_correction_approvals: { where: { approver_id: actorEmpId, deleted_at: null }, select: { approval_id: true } } },
      });
      if (!request) throw new NotFoundException(`Request #${entityId} not found`);
      if (request.emp_id === actorEmpId || request.attendance_correction_approvals.length > 0 || (await this.isAdmin(actorEmpId))) return;
      throw new ForbiddenException('You do not have permission to open this proof.');
    }

    if (norm === 'TASK') {
      if (!entityId || entityId <= 0) return;
      const task = await this.prisma.tasks.findFirst({
        where: { task_id: entityId, deleted_at: null },
        select: {
          task_id: true,
          project_id: true,
          source: true,
          created_by: true,
          lead_employee_id: true,
          qa_assignee_id: true,
          projects: { select: { project_manager_id: true } },
          task_assignees: { where: { deleted_at: null }, select: { employee_id: true } },
          task_watchers: { where: { deleted_at: null }, select: { employee_id: true } },
          other_tasks: {
            where: { deleted_at: null },
            select: {
              task_assignees: { where: { deleted_at: null }, select: { employee_id: true } },
            },
          },
        },
      });
      if (!task) throw new NotFoundException(`Task #${entityId} not found`);
      if (await this.isAdmin(actorEmpId)) return;
      if (task.projects?.project_manager_id === actorEmpId) return;
      if (task.lead_employee_id === actorEmpId || task.qa_assignee_id === actorEmpId) return;
      if (task.source === 'quick' && task.created_by === actorEmpId) return;
      if (task.task_assignees.some((a) => a.employee_id === actorEmpId)) return;
      if (task.task_watchers.some((w) => w.employee_id === actorEmpId)) return;
      if (task.other_tasks.some((sub) => sub.task_assignees.some((a) => a.employee_id === actorEmpId))) return;
      throw new ForbiddenException('You do not have permission to access attachments on this task.');
    }

    if (norm === 'PROJECT_BUG') {
      if (!entityId || entityId <= 0) return;
      const bug = await this.prisma.project_bugs.findFirst({
        where: { bug_id: entityId, deleted_at: null },
        select: {
          bug_id: true,
          assigned_to: true,
          reported_by: true,
          qa_assignee_id: true,
          projects: {
            select: {
              project_manager_id: true,
              project_members: { where: { employee_id: actorEmpId, deleted_at: null }, select: { member_id: true } },
            },
          },
        },
      });
      if (!bug) throw new NotFoundException(`Bug #${entityId} not found`);
      if (await this.isAdmin(actorEmpId)) return;
      if (bug.projects?.project_manager_id === actorEmpId) return;
      if (bug.assigned_to === actorEmpId || bug.reported_by === actorEmpId || bug.qa_assignee_id === actorEmpId) return;
      // A QA person reads every bug of the projects they belong to
      if (bug.projects?.project_members.length && (await this.isQaPerson(actorEmpId))) return;
      throw new ForbiddenException('You do not have permission to access attachments on this bug.');
    }
  }

  private async isQaPerson(empId: number): Promise<boolean> {
    const employee = await this.prisma.employees.findUnique({ where: { emp_id: empId }, select: { roles_employees_role_idToroles: { select: { role_name: true } } } });
    return isQaRoleName(employee?.roles_employees_role_idToroles?.role_name);
  }

  async assertCanDeleteAttachment(attachmentId: number, actorEmpId: number) {
    const existing = await this.getAttachmentById(attachmentId);
    const norm = existing.entity_type.trim().toUpperCase();
    if (norm !== 'TASK' && norm !== 'PROJECT_BUG') {
      return existing;
    }
    if (existing.created_by === actorEmpId) return existing;
    if (await this.isAdmin(actorEmpId)) return existing;

    if (norm === 'TASK' && existing.entity_id > 0) {
      const task = await this.prisma.tasks.findFirst({
        where: { task_id: existing.entity_id, deleted_at: null },
        select: { projects: { select: { project_manager_id: true } } },
      });
      if (task?.projects?.project_manager_id === actorEmpId) return existing;
    }

    if (norm === 'PROJECT_BUG' && existing.entity_id > 0) {
      const bug = await this.prisma.project_bugs.findFirst({
        where: { bug_id: existing.entity_id, deleted_at: null },
        select: { projects: { select: { project_manager_id: true } } },
      });
      if (bug?.projects?.project_manager_id === actorEmpId) return existing;
    }

    throw new ForbiddenException(
      'Only the uploader, the project manager, or an admin can delete this attachment.',
    );
  }

  async assertIssueUploadAllowed(
    entityType: string,
    entityId: number,
    file: { size: number; mimetype: string } | undefined,
  ): Promise<void> {
    if (!file) {
      throw new BadRequestException('File is required for upload');
    }
    if (file.size <= 0) {
      throw new BadRequestException('Empty files cannot be uploaded.');
    }
    if (file.size > MAX_ISSUE_FILE_BYTES) {
      throw new BadRequestException('File exceeds the 25 MB limit.');
    }
    if (!isAllowedIssueAttachmentMime(file.mimetype)) {
      throw new BadRequestException(
        'That file type is not allowed. Upload an image, video, audio, PDF, text, JSON, archive, or Office document.',
      );
    }

    const norm = entityType.trim().toUpperCase();
    if ((norm === 'TASK' || norm === 'PROJECT_BUG') && entityId > 0) {
      const count = await this.prisma.attachments.count({
        where: { entity_type: norm, entity_id: entityId, deleted_at: null },
      });
      if (count >= MAX_ISSUE_ATTACHMENTS) {
        throw new BadRequestException(
          `Maximum ${MAX_ISSUE_ATTACHMENTS} attachments allowed per issue.`,
        );
      }
    }
  }

  async streamAttachmentFile(
    attachment: {
      attachment_id?: number;
      file_url: string;
      mime_type: string;
      file_name: string;
    },
    res: Response,
    range?: string,
  ): Promise<StreamableFile> {
    const cloud = await this.store.readCloud(attachment.file_url);
    let filePath: string | null = null;
    if (!cloud) {
      const relativePath = attachment.file_url.startsWith('/files/attachments/')
        ? path.join('attachments', attachment.file_url.replace('/files/attachments/', ''))
        : attachment.file_url.replace(/^[/\\]+/, '');
      filePath = attachment.file_url.startsWith(CLOUD_URL_PREFIX)
        ? null
        : findStoredFile(relativePath);
    }

    if (!cloud && !filePath) {
      throw new NotFoundException(
        `Physical file for attachment #${attachment.attachment_id ?? '?'} not found on server`,
      );
    }

    const open = (r?: { start: number; end: number }) =>
      cloud
        ? Readable.from(r ? cloud.subarray(r.start, r.end + 1) : cloud)
        : fs.createReadStream(filePath!, r);

    const mime = attachment.mime_type || 'application/octet-stream';
    const inline = !['text/html', 'image/svg+xml'].includes(
      mime.toLowerCase().split(';')[0].trim(),
    );
    res.set({
      'Content-Type': mime,
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${encodeURIComponent(attachment.file_name)}"`,
      'Accept-Ranges': 'bytes',
      'X-Content-Type-Options': 'nosniff',
    });

    const size = cloud ? cloud.length : fs.statSync(filePath!).size;
    const m = range ? /^bytes=(\d*)-(\d*)$/.exec(range.trim()) : null;
    if (m && (m[1] !== '' || m[2] !== '')) {
      const start = m[1] === '' ? Math.max(size - Number(m[2]), 0) : Number(m[1]);
      const end =
        m[1] === '' || m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
      if (start >= size || start > end) {
        res.status(416).set({ 'Content-Range': `bytes */${size}` });
        return new StreamableFile(Buffer.alloc(0));
      }
      res.status(206).set({
        'Content-Range': `bytes ${start}-${end}/${size}`,
        'Content-Length': String(end - start + 1),
      });
      return new StreamableFile(open({ start, end }));
    }
    res.set({ 'Content-Length': String(size) });
    return new StreamableFile(open());
  }

  async logEntityActivity(input: {
    entityType: 'TASK' | 'BUG';
    entityId: number;
    event: 'attachment_added' | 'attachment_removed';
    summary: string;
    actorEmpId: number;
    details?: Record<string, unknown>;
  }): Promise<void> {
    await this.prisma.activity_logs.create({
      data: {
        entity_type: input.entityType,
        entity_id: input.entityId,
        event: input.event,
        summary: input.summary,
        details: (input.details ?? {}) as any,
        performed_by: input.actorEmpId,
      },
    });
  }
}

