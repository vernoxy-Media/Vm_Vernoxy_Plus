import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../../core/prisma/prisma.service';
import { ConflictSalesError, NotFoundSalesError } from '../../domain/errors/sales.errors';
import type { DocumentAvailability, DocumentFileType } from '../../domain/services/document-file.service';
import {
  DocumentDetails,
  DocumentHistoryEntry,
  DocumentRecord,
  DocumentVersion,
  ListDocumentsParams,
  NewDocumentFile,
  SalesDocumentRepositoryPort,
  StoredDocumentFile,
} from '../../application/ports/sales-document.repository.port';

const ENTITY = 'SALES_DOCUMENT';
const NAME = { select: { name: true } } as const;
const VERSION_INCLUDE = { employees: NAME } satisfies Prisma.sales_document_versionsInclude;
const INCLUDE = {
  category: { select: { label: true } },
  created: NAME,
  current_version: { include: VERSION_INCLUDE },
} satisfies Prisma.sales_documentsInclude;
type DocumentRow = Prisma.sales_documentsGetPayload<{ include: typeof INCLUDE }>;
type VersionRow = Prisma.sales_document_versionsGetPayload<{ include: typeof VERSION_INCLUDE }>;

const toVersion = (v: VersionRow): DocumentVersion => ({
  version_id: v.version_id,
  version_no: v.version_no,
  file_name: v.file_name,
  mime_type: v.mime_type,
  file_type: v.file_type as DocumentFileType,
  file_size: v.file_size,
  has_thumbnail: v.thumb_url !== null,
  note: v.note,
  uploaded_at: v.uploaded_at,
  uploaded_by: v.employees?.name ?? null,
});

const toRecord = (d: DocumentRow): DocumentRecord => ({
  document_id: d.document_id,
  name: d.name,
  category_id: d.category_id,
  category: d.category.label,
  description: d.description,
  available_for: d.available_for as DocumentAvailability,
  is_active: d.is_active,
  created_at: d.created_at,
  created_by: d.created?.name ?? null,
  updated_at: d.updated_at,
  current: toVersion(d.current_version as VersionRow),
});

/** A document is saved together with its first file, so a row without a current file is never shown. */
const LIVE = { deleted_at: null, current_version_id: { not: null } } satisfies Prisma.sales_documentsWhereInput;

@Injectable()
export class PrismaSalesDocumentRepository implements SalesDocumentRepositoryPort {
  constructor(private readonly prisma: PrismaService) {}

  async list(p: ListDocumentsParams) {
    const where: Prisma.sales_documentsWhereInput = {
      ...LIVE,
      ...(p.is_active !== undefined ? { is_active: p.is_active } : {}),
      ...(p.category_id ? { category_id: p.category_id } : {}),
      ...(p.channel ? { available_for: { in: [p.channel, 'Both'] } } : {}),
      ...(p.file_type ? { current_version: { is: { file_type: p.file_type } } } : {}),
      ...(p.q
        ? {
            OR: [
              { name: { contains: p.q, mode: 'insensitive' } },
              { description: { contains: p.q, mode: 'insensitive' } },
              { category: { is: { label: { contains: p.q, mode: 'insensitive' } } } },
            ],
          }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.sales_documents.findMany({
        where,
        include: INCLUDE,
        orderBy: [{ is_active: 'desc' }, { name: 'asc' }, { document_id: 'asc' }],
        skip: (p.page - 1) * p.limit,
        take: p.limit,
      }),
      this.prisma.sales_documents.count({ where }),
    ]);
    return { items: rows.map(toRecord), total };
  }

  async get(documentId: number): Promise<DocumentRecord | null> {
    const row = await this.prisma.sales_documents.findFirst({ where: { ...LIVE, document_id: documentId }, include: INCLUDE });
    return row ? toRecord(row) : null;
  }

  async versions(documentId: number): Promise<DocumentVersion[]> {
    const rows = await this.prisma.sales_document_versions.findMany({ where: { document_id: documentId }, include: VERSION_INCLUDE, orderBy: { version_no: 'desc' } });
    return rows.map(toVersion);
  }

  async history(documentId: number): Promise<DocumentHistoryEntry[]> {
    const rows = await this.prisma.activity_logs.findMany({
      where: { entity_type: ENTITY, entity_id: documentId },
      include: { employees: NAME },
      orderBy: [{ performed_at: 'desc' }, { log_id: 'desc' }],
      take: 100,
    });
    return rows.map((r) => ({ log_id: Number(r.log_id), event: r.event, summary: r.summary, at: r.performed_at, by: r.employees?.name ?? null }));
  }

  async file(documentId: number, versionId?: number): Promise<StoredDocumentFile | null> {
    const row = await this.prisma.sales_document_versions.findFirst({
      where: versionId !== undefined ? { document_id: documentId, version_id: versionId } : { current_of: { some: { document_id: documentId } } },
      select: { file_name: true, mime_type: true, file_url: true, thumb_url: true },
    });
    return row;
  }

  async categories() {
    const rows = await this.prisma.master_lookup.findMany({
      where: { lookup_type: 'document_category', is_active: true, deleted_at: null },
      orderBy: [{ sort_order: 'asc' }, { label: 'asc' }],
      select: { lookup_id: true, label: true },
    });
    return rows.map((r) => ({ id: r.lookup_id, label: r.label }));
  }

  async isActiveCategory(categoryId: number): Promise<boolean> {
    return (await this.prisma.master_lookup.count({ where: { lookup_id: categoryId, lookup_type: 'document_category', is_active: true, deleted_at: null } })) > 0;
  }

  async nameTaken(name: string, exceptDocumentId?: number): Promise<boolean> {
    // equals + insensitive is an ILIKE: % and _ in a name must not act as wildcards
    const exact = name.replace(/[\\%_]/g, (c) => `\\${c}`);
    return (
      (await this.prisma.sales_documents.count({
        where: { deleted_at: null, name: { equals: exact, mode: 'insensitive' }, ...(exceptDocumentId ? { document_id: { not: exceptDocumentId } } : {}) },
      })) > 0
    );
  }

  async create(details: DocumentDetails, file: NewDocumentFile, actorEmpId: number): Promise<number> {
    return this.unique(() =>
      this.prisma.$transaction(async (tx) => {
        const doc = await tx.sales_documents.create({ data: { ...details, created_by: actorEmpId }, select: { document_id: true } });
        const version = await tx.sales_document_versions.create({ data: { ...file, document_id: doc.document_id, version_no: 1, uploaded_by: actorEmpId }, select: { version_id: true } });
        await tx.sales_documents.update({ where: { document_id: doc.document_id }, data: { current_version_id: version.version_id } });
        await this.log(tx, doc.document_id, 'DOCUMENT_ADDED', `Uploaded ${file.file_name}`, { version_no: 1, file_name: file.file_name }, actorEmpId);
        return doc.document_id;
      }),
    );
  }

  async update(documentId: number, patch: Partial<DocumentDetails>, log: { event: string; summary: string; changes: Record<string, unknown> }, actorEmpId: number): Promise<void> {
    await this.unique(() =>
      this.prisma.$transaction(async (tx) => {
        await tx.sales_documents.update({ where: { document_id: documentId }, data: { ...patch, updated_at: new Date(), updated_by: actorEmpId } });
        await this.log(tx, documentId, log.event, log.summary, { changes: log.changes }, actorEmpId);
      }),
    );
  }

  async addVersion(documentId: number, file: NewDocumentFile, actorEmpId: number): Promise<number> {
    return this.prisma.$transaction(async (tx) => {
      // Two people uploading at once: the second one waits here and gets the next number
      const locked = await tx.$queryRaw<unknown[]>`SELECT document_id FROM sales_documents WHERE document_id = ${documentId} AND deleted_at IS NULL FOR UPDATE`;
      if (locked.length === 0) throw new NotFoundSalesError('Document not found', 'DOCUMENT_NOT_FOUND', 'id');
      const last = await tx.sales_document_versions.aggregate({ where: { document_id: documentId }, _max: { version_no: true } });
      const version_no = (last._max.version_no ?? 0) + 1;
      const version = await tx.sales_document_versions.create({ data: { ...file, document_id: documentId, version_no, uploaded_by: actorEmpId }, select: { version_id: true } });
      await tx.sales_documents.update({ where: { document_id: documentId }, data: { current_version_id: version.version_id, updated_at: new Date(), updated_by: actorEmpId } });
      await this.log(tx, documentId, 'DOCUMENT_VERSION_ADDED', `Uploaded version ${version_no}: ${file.file_name}`, { version_no, file_name: file.file_name, note: file.note }, actorEmpId);
      return version_no;
    });
  }

  private async unique<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new ConflictSalesError('A document with this name was just added. Use another name.', 'DOCUMENT_NAME_TAKEN', 'name');
      }
      throw err;
    }
  }

  private async log(tx: Prisma.TransactionClient, documentId: number, event: string, summary: string, details: Record<string, unknown>, actor: number): Promise<void> {
    await tx.activity_logs.create({ data: { entity_type: ENTITY, entity_id: documentId, event, summary, details: details as Prisma.InputJsonValue, performed_by: actor } });
  }
}
