import { ConflictSalesError, FieldError, FieldValidationError, ForbiddenSalesError, NotFoundSalesError } from '../../domain/errors/sales.errors';
import {
  availabilityProblem,
  channelProblem,
  DOCUMENT_CHANNELS,
  DOCUMENT_FILE_TYPES,
  DOCUMENT_FORMATS,
  DocumentAvailability,
  EMAIL_MAX_BYTES,
  inspectDocumentFile,
  MAX_DOCUMENT_BYTES,
} from '../../domain/services/document-file.service';
import { cleanText } from '../../domain/services/sales-normalization.service';
import { SalesActor } from '../ports/sales-access-policy.port';
import {
  DocumentDetails,
  DocumentRecord,
  ListDocumentsParams,
  NewDocumentFile,
  SalesDocumentFilePort,
  SalesDocumentRepositoryPort,
  StoredDocumentFile,
} from '../ports/sales-document.repository.port';
import { canManageCampaigns } from './campaign-access';

export interface UploadedDocumentFile {
  name: string;
  buffer: Buffer;
}
export interface DocumentInput {
  name?: string | null;
  category_id?: number | null;
  description?: string | null;
  available_for?: string | null;
  is_active?: boolean;
}

const REQUIRED = 'Please fill this field.';
const LABEL: Record<string, string> = { name: 'name', category_id: 'category', description: 'description', available_for: 'sharing channel' };

/**
 * The Document Catalogue. The Admin and Campaign Managers keep it; everybody else who works in campaigns
 * sees, previews and downloads the active documents only.
 */
export class DocumentUseCases {
  constructor(
    private readonly repo: SalesDocumentRepositoryPort,
    private readonly files: SalesDocumentFilePort,
  ) {}

  async masters(actor: SalesActor) {
    return {
      can_manage: canManageCampaigns(actor),
      categories: await this.repo.categories(),
      file_types: DOCUMENT_FILE_TYPES,
      max_bytes: MAX_DOCUMENT_BYTES,
      email_max_bytes: EMAIL_MAX_BYTES,
      /** Extension -> the biggest file WhatsApp takes (null: not accepted). */
      formats: Object.fromEntries(Object.entries(DOCUMENT_FORMATS).map(([ext, f]) => [ext, f.whatsapp])),
    };
  }

  async list(p: ListDocumentsParams, actor: SalesActor) {
    const { items, total } = await this.repo.list(canManageCampaigns(actor) ? p : { ...p, is_active: true });
    return { items: items.map((d) => this.withChannels(d)), total, page: p.page, limit: p.limit };
  }

  async get(documentId: number, actor: SalesActor) {
    const doc = await this.find(documentId, actor);
    if (!canManageCampaigns(actor)) return { ...this.withChannels(doc), can_manage: false, versions: [], history: [] };
    const [versions, history] = await Promise.all([this.repo.versions(documentId), this.repo.history(documentId)]);
    return { ...this.withChannels(doc), can_manage: true, versions, history };
  }

  /** The file to open. An older version is for those who manage the catalogue. */
  async file(documentId: number, versionId: number | undefined, actor: SalesActor): Promise<StoredDocumentFile> {
    await this.find(documentId, actor);
    if (versionId !== undefined && !canManageCampaigns(actor)) throw new ForbiddenSalesError('Only the current file of a document can be opened.');
    const file = await this.repo.file(documentId, versionId);
    if (!file) throw new NotFoundSalesError('File not found', 'DOCUMENT_FILE_NOT_FOUND', 'id');
    return file;
  }

  async create(input: DocumentInput, upload: UploadedDocumentFile | null, actor: SalesActor) {
    this.assertManage(actor);
    const errors: FieldError[] = [];
    const checked = upload ? inspectDocumentFile(upload.name, upload.buffer) : { error: 'Choose a file.' };
    if ('error' in checked) errors.push({ field: 'file', message: checked.error });
    const details = await this.validate(
      { name: input.name, category_id: input.category_id, description: input.description, available_for: input.available_for ?? 'Both' },
      'error' in checked ? null : checked,
      errors,
    );
    if (errors.length > 0) throw new FieldValidationError(errors);
    const file = await this.store(upload as UploadedDocumentFile, null);
    const id = await this.repo.create({ ...(details as Omit<DocumentDetails, 'is_active'>), is_active: input.is_active ?? true }, file, actor.emp_id);
    return this.get(id, actor);
  }

  async update(documentId: number, input: DocumentInput, actor: SalesActor) {
    this.assertManage(actor);
    const doc = await this.find(documentId, actor);
    const errors: FieldError[] = [];
    const patch: Partial<DocumentDetails> = await this.validate(input, doc.current, errors, doc);
    if (input.is_active !== undefined) patch.is_active = input.is_active;
    if (errors.length > 0) throw new FieldValidationError(errors);

    const changes: Record<string, { from: unknown; to: unknown }> = {};
    for (const key of Object.keys(patch) as Array<keyof DocumentDetails>) {
      if (patch[key] !== doc[key]) changes[key] = { from: doc[key], to: patch[key] };
      else delete patch[key];
    }
    if (Object.keys(changes).length > 0) {
      const edited = Object.keys(changes).filter((k) => k !== 'is_active').map((k) => LABEL[k]);
      const parts = [
        ...(edited.length > 0 ? [`Changed ${edited.join(', ')}`] : []),
        ...(changes.is_active ? [patch.is_active ? 'Made active' : 'Made inactive'] : []),
      ];
      await this.repo.update(documentId, patch, { event: 'DOCUMENT_UPDATED', summary: parts.join('. '), changes }, actor.emp_id);
    }
    return this.get(documentId, actor);
  }

  async addVersion(documentId: number, upload: UploadedDocumentFile | null, note: string | null | undefined, actor: SalesActor) {
    this.assertManage(actor);
    const doc = await this.find(documentId, actor);
    const text = cleanText(note);
    const checked = upload ? inspectDocumentFile(upload.name, upload.buffer) : { error: 'Choose a file.' };
    const problem = 'error' in checked ? checked.error : availabilityProblem(checked, doc.available_for);
    const errors: FieldError[] = [];
    if (problem) errors.push({ field: 'file', message: problem });
    if (text && text.length > 300) errors.push({ field: 'note', message: 'Use at most 300 characters.' });
    if (errors.length > 0) throw new FieldValidationError(errors);
    await this.repo.addVersion(documentId, await this.store(upload as UploadedDocumentFile, text), actor.emp_id);
    return this.get(documentId, actor);
  }

  // ------------------------------------------------------------- helpers ----

  private assertManage(actor: SalesActor): void {
    if (!canManageCampaigns(actor)) throw new ForbiddenSalesError('Only the Admin and campaign managers can change the Document Catalogue.');
  }

  private async find(documentId: number, actor: SalesActor): Promise<DocumentRecord> {
    const doc = await this.repo.get(documentId);
    if (!doc || (!doc.is_active && !canManageCampaigns(actor))) throw new NotFoundSalesError('Document not found', 'DOCUMENT_NOT_FOUND', 'id');
    return doc;
  }

  /** Tells the screens why a document cannot go through a channel, so nobody finds out only when sending. */
  private withChannels(d: DocumentRecord) {
    const off = (c: 'Email' | 'WhatsApp') => (d.available_for === 'Both' || d.available_for === c ? channelProblem(d.current, c) : `Not offered for ${c}.`);
    return { ...d, email_problem: off('Email'), whatsapp_problem: off('WhatsApp') };
  }

  /** Checks only the fields that were sent; a new document sends all of them. */
  private async validate(
    input: DocumentInput,
    file: { file_name: string; file_size: number } | null,
    errors: FieldError[],
    current?: DocumentRecord,
  ): Promise<Partial<DocumentDetails>> {
    const out: Partial<DocumentDetails> = {};
    const sent = (key: keyof DocumentInput) => !current || input[key] !== undefined;
    if (sent('name')) {
      const name = cleanText(input.name);
      if (!name) errors.push({ field: 'name', message: REQUIRED });
      else if (name.length > 150) errors.push({ field: 'name', message: 'Use at most 150 characters.' });
      else if (await this.repo.nameTaken(name, current?.document_id)) {
        errors.push({ field: 'name', message: 'A document with this name exists. Open it and upload a new version, or use another name.' });
      } else out.name = name;
    }
    if (sent('category_id')) {
      const id = input.category_id ?? null;
      if (id === null) errors.push({ field: 'category_id', message: REQUIRED });
      else if (id !== current?.category_id && !(await this.repo.isActiveCategory(id))) errors.push({ field: 'category_id', message: 'Choose a category from the list.' });
      else out.category_id = id;
    }
    if (sent('description')) {
      const text = cleanText(input.description);
      if (text && text.length > 1000) errors.push({ field: 'description', message: 'Use at most 1000 characters.' });
      else out.description = text ?? null;
    }
    if (sent('available_for')) {
      const value = input.available_for as DocumentAvailability;
      const problem = !DOCUMENT_CHANNELS.includes(value) ? 'Choose Email, WhatsApp or Both.' : file ? availabilityProblem(file, value) : null;
      if (problem) errors.push({ field: 'available_for', message: problem });
      else out.available_for = value;
    }
    return out;
  }

  private async store(upload: UploadedDocumentFile, note: string | null): Promise<NewDocumentFile> {
    const file = inspectDocumentFile(upload.name, upload.buffer);
    if ('error' in file) throw new FieldValidationError([{ field: 'file', message: file.error }]);
    const picture = file.file_type === 'Image' ? await this.files.thumbnail(upload.buffer) : null;
    try {
      const file_url = await this.files.save(file.file_name, upload.buffer);
      const thumb_url = picture ? await this.files.save('thumbnail.webp', picture) : null;
      return { ...file, file_url, thumb_url, note };
    } catch {
      // For example the storage plan has a smaller limit for one file than the catalogue
      throw new ConflictSalesError('The file could not be saved in the storage. Try again, or use a smaller file.', 'DOCUMENT_STORAGE_FAILED', 'file');
    }
  }
}
