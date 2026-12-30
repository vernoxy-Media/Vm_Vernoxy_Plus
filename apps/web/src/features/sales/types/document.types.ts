export type DocumentFileType = 'PDF' | 'Image' | 'Video' | 'Other';
export type DocumentAvailability = 'Email' | 'WhatsApp' | 'Both';

export interface DocumentVersion {
  version_id: number;
  version_no: number;
  file_name: string;
  mime_type: string;
  file_type: DocumentFileType;
  file_size: number;
  has_thumbnail: boolean;
  note: string | null;
  uploaded_at: string;
  uploaded_by: string | null;
}

export interface SalesDocument {
  document_id: number;
  name: string;
  category_id: number;
  category: string;
  description: string | null;
  available_for: DocumentAvailability;
  is_active: boolean;
  created_at: string;
  created_by: string | null;
  updated_at: string | null;
  current: DocumentVersion;
  /** Why it cannot go through this channel; null when it can. */
  email_problem: string | null;
  whatsapp_problem: string | null;
}

export interface SalesDocumentDetail extends SalesDocument {
  can_manage: boolean;
  /** Filled for those who manage the catalogue. */
  versions: DocumentVersion[];
  history: { log_id: number; event: string; summary: string; at: string; by: string | null }[];
}

export interface DocumentMasters {
  can_manage: boolean;
  categories: { id: number; label: string }[];
  file_types: DocumentFileType[];
  max_bytes: number;
  email_max_bytes: number;
  /** Extension -> the biggest file WhatsApp takes (null: it does not take the format). */
  formats: Record<string, number | null>;
}

export interface DocumentFilters {
  q?: string;
  category_id?: number;
  file_type?: string;
  channel?: string;
  is_active?: boolean;
  page: number;
  limit: number;
}

export interface DocumentValues {
  name: string;
  category_id: number;
  description: string;
  available_for: DocumentAvailability;
}
