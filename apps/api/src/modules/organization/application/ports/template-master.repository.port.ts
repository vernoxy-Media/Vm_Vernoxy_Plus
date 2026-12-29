import {
  CreatableTemplateCategoryKey,
  TemplateMasterCategoryKey,
  TemplateMasterItem,
} from '../../domain/entities/template-master';

export const TEMPLATE_MASTER_REPOSITORY_TOKEN = Symbol('TEMPLATE_MASTER_REPOSITORY_TOKEN');

export interface TemplateMasterListFilter {
  search?: string;
  category?: TemplateMasterCategoryKey;
  status?: 'active' | 'inactive' | 'all';
  page: number;
  limit: number;
}

export interface CreateTemplateMasterInput {
  code: string;
  name: string;
  category: CreatableTemplateCategoryKey;
  purpose: string;
  description?: string | null;
  content_html: string;
  is_active: boolean;
  created_by: number;
}

export interface UpdateTemplateMasterInput {
  name?: string;
  category?: CreatableTemplateCategoryKey;
  purpose?: string;
  description?: string | null;
  content_html?: string;
  is_active?: boolean;
  updated_by: number;
}

export interface TemplateMasterRepositoryPort {
  list(filter: TemplateMasterListFilter): Promise<{ items: TemplateMasterItem[]; total: number }>;
  findById(templateId: number): Promise<TemplateMasterItem | null>;
  create(input: CreateTemplateMasterInput): Promise<TemplateMasterItem>;
  update(templateId: number, input: UpdateTemplateMasterInput): Promise<TemplateMasterItem>;
  setActive(templateId: number, isActive: boolean, updatedBy: number): Promise<TemplateMasterItem>;
  softDelete(templateId: number, deletedBy: number): Promise<void>;
}
