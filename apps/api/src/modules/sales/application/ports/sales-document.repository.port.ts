import type { DocumentAvailability, DocumentFileType, SendChannel } from '../../domain/services/document-file.service';

export interface DocumentVersion {
  version_id: number;
  version_no: number;
  file_name: string;
  mime_type: string;
  file_type: DocumentFileType;
  file_size: number;
  has_thumbnail: boolean;
  note: string | null;
  uploaded_at: Date;
  uploaded_by: string | null;
}

/** Where the bytes are. Never sent to the browser. */
export interface StoredDocumentFile {
  file_name: string;
  mime_type: string;
  file_url: string;
  thumb_url: string | null;
}

export interface DocumentRecord {
  document_id: number;
  name: string;
  category_id: number;
  category: string;
  description: string | null;
  available_for: DocumentAvailability;
  is_active: boolean;
  created_at: Date;
  created_by: string | null;
  updated_at: Date | null;
  current: DocumentVersion;
}

export interface DocumentHistoryEntry {
  log_id: number;
  event: string;
  summary: string;
  at: Date;
  by: string | null;
}

export interface ListDocumentsParams {
  q?: string;
  category_id?: number;
  file_type?: DocumentFileType;
  /** Documents that may be sent through this channel. */
  channel?: SendChannel;
  is_active?: boolean;
  page: number;
  limit: number;
}

export interface NewDocumentFile {
  file_name: string;
  mime_type: string;
  file_type: DocumentFileType;
  file_size: number;
  file_url: string;
  thumb_url: string | null;
  note: string | null;
}

export interface DocumentDetails {
  name: string;
  category_id: number;
  description: string | null;
  available_for: DocumentAvailability;
  is_active: boolean;
}

export interface SalesDocumentRepositoryPort {
  list(p: ListDocumentsParams): Promise<{ items: DocumentRecord[]; total: number }>;
  get(documentId: number): Promise<DocumentRecord | null>;
  versions(documentId: number): Promise<DocumentVersion[]>;
  history(documentId: number): Promise<DocumentHistoryEntry[]>;
  /** The current file, or the one of a version of this document. */
  file(documentId: number, versionId?: number): Promise<StoredDocumentFile | null>;
  categories(): Promise<Array<{ id: number; label: string }>>;
  isActiveCategory(categoryId: number): Promise<boolean>;
  nameTaken(name: string, exceptDocumentId?: number): Promise<boolean>;
  /** Throws ConflictSalesError when somebody saved the same name a moment earlier. */
  create(details: DocumentDetails, file: NewDocumentFile, actorEmpId: number): Promise<number>;
  update(documentId: number, patch: Partial<DocumentDetails>, log: { event: string; summary: string; changes: Record<string, unknown> }, actorEmpId: number): Promise<void>;
  addVersion(documentId: number, file: NewDocumentFile, actorEmpId: number): Promise<number>;
}
export const SALES_DOCUMENT_REPOSITORY_PORT_TOKEN = Symbol('SalesDocumentRepositoryPort');

/** Keeps the bytes of a file, and makes the small picture shown in the list. */
export interface SalesDocumentFilePort {
  save(fileName: string, buffer: Buffer): Promise<string>;
  /** Null when the file is not in the storage. */
  read(fileUrl: string): Promise<Buffer | null>;
  /** Null when no picture can be made; a document is never refused for that. */
  thumbnail(buffer: Buffer): Promise<Buffer | null>;
}
export const SALES_DOCUMENT_FILE_PORT_TOKEN = Symbol('SalesDocumentFilePort');
