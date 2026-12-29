import {
  PlaceholderDefinition,
  TemplatePlaceholderService,
} from '../services/template-placeholder.service';

export const TEMPLATE_MASTER_CATEGORY_KEYS = [
  'quotation',
  'salary_slip',
  'internship_confirmation',
  'internship_completion',
] as const;

export type TemplateMasterCategoryKey = (typeof TEMPLATE_MASTER_CATEGORY_KEYS)[number];

export const CREATABLE_TEMPLATE_CATEGORIES = [
  'salary_slip',
  'internship_confirmation',
  'internship_completion',
] as const;

export type CreatableTemplateCategoryKey = (typeof CREATABLE_TEMPLATE_CATEGORIES)[number];

export interface TemplateCategoryMeta {
  key: TemplateMasterCategoryKey;
  label: string;
  applicable_module: string;
  is_creatable: boolean;
  editor_url?: string;
  placeholders: PlaceholderDefinition[];
}

const placeholderService = new TemplatePlaceholderService();

export const TEMPLATE_MASTER_CATEGORIES: TemplateCategoryMeta[] = [
  {
    key: 'quotation',
    label: 'Quotation',
    applicable_module: 'Clients / Leads',
    is_creatable: false,
    editor_url: '/sales/quotation-master',
    placeholders: placeholderService.getRegistryForCategory('quotation'),
  },
  {
    key: 'salary_slip',
    label: 'Salary Slip',
    applicable_module: 'Salary & Payroll',
    is_creatable: true,
    placeholders: placeholderService.getRegistryForCategory('salary_slip'),
  },
  {
    key: 'internship_confirmation',
    label: 'Internship Confirmation Letter',
    applicable_module: 'Employee Details',
    is_creatable: true,
    placeholders: placeholderService.getRegistryForCategory('internship_confirmation'),
  },
  {
    key: 'internship_completion',
    label: 'Internship Completion Letter',
    applicable_module: 'Employee Details',
    is_creatable: true,
    placeholders: placeholderService.getRegistryForCategory('internship_completion'),
  },
];

export interface TemplateMasterItem {
  template_id: number;
  code: string;
  name: string;
  category: TemplateMasterCategoryKey;
  category_label: string;
  purpose: string;
  description: string | null;
  content_html: string;
  is_active: boolean;
  is_readonly: boolean;
  editor_url: string | null;
  created_at: string;
  updated_at: string | null;
}

export interface TemplateMasterListResult {
  items: TemplateMasterItem[];
  total: number;
  page: number;
  limit: number;
  total_pages: number;
}

export class TemplateNotFoundError extends Error {
  constructor(message = 'Template not found') {
    super(message);
    this.name = 'TemplateNotFoundError';
  }
}

export class TemplateValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TemplateValidationError';
  }
}

export function isCreatableCategory(cat: string): cat is CreatableTemplateCategoryKey {
  return (CREATABLE_TEMPLATE_CATEGORIES as readonly string[]).includes(cat);
}

export function isValidCategory(cat: string): cat is TemplateMasterCategoryKey {
  return (TEMPLATE_MASTER_CATEGORY_KEYS as readonly string[]).includes(cat);
}

export function getCategoryLabel(cat: TemplateMasterCategoryKey): string {
  return TEMPLATE_MASTER_CATEGORIES.find((c) => c.key === cat)?.label ?? cat;
}
