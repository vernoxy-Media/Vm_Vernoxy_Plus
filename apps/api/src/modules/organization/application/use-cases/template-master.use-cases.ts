import {
  TEMPLATE_MASTER_CATEGORIES,
  TemplateCategoryMeta,
  TemplateMasterItem,
  TemplateMasterListResult,
  TemplateNotFoundError,
  TemplateValidationError,
  isCreatableCategory,
  isValidCategory,
} from '../../domain/entities/template-master';
import { hasTemplateContent, sanitizeTemplateHtml } from '../../domain/services/template-html.service';
import { TemplatePlaceholderService } from '../../domain/services/template-placeholder.service';
import {
  TemplateMasterListFilter,
  TemplateMasterRepositoryPort,
} from '../ports/template-master.repository.port';

export interface CreateTemplateCommand {
  name: string;
  category: string;
  purpose: string;
  description?: string | null;
  content_html: string;
  is_active: boolean;
}

export interface UpdateTemplateCommand {
  name?: string;
  category?: string;
  purpose?: string;
  description?: string | null;
  content_html?: string;
  is_active?: boolean;
}

export class TemplateMasterUseCases {
  private readonly placeholders = new TemplatePlaceholderService();

  constructor(private readonly repo: TemplateMasterRepositoryPort) {}

  getCategories(): TemplateCategoryMeta[] {
    return TEMPLATE_MASTER_CATEGORIES;
  }

  async list(params: {
    search?: string;
    category?: string;
    status?: 'active' | 'inactive' | 'all';
    page?: number;
    limit?: number;
  }): Promise<TemplateMasterListResult> {
    const page = Math.max(1, params.page ?? 1);
    const limit = Math.min(100, Math.max(1, params.limit ?? 20));
    if (params.category && !isValidCategory(params.category)) {
      throw new TemplateValidationError(`Unsupported template category: ${params.category}`);
    }

    const filter: TemplateMasterListFilter = {
      search: params.search?.trim() || undefined,
      category: params.category && isValidCategory(params.category) ? params.category : undefined,
      status: params.status ?? 'all',
      page,
      limit,
    };

    const { items, total } = await this.repo.list(filter);
    return {
      items,
      total,
      page,
      limit,
      total_pages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getById(templateId: number): Promise<TemplateMasterItem> {
    const tpl = await this.repo.findById(templateId);
    if (!tpl) {
      throw new TemplateNotFoundError(`Template ${templateId} not found`);
    }
    return tpl;
  }

  async create(cmd: CreateTemplateCommand, adminId: number): Promise<TemplateMasterItem> {
    const name = cmd.name?.trim();
    if (!name) throw new TemplateValidationError('Template name is required');
    const purpose = cmd.purpose?.trim();
    if (!purpose) throw new TemplateValidationError('Template purpose is required');
    if (!isCreatableCategory(cmd.category)) {
      throw new TemplateValidationError(
        'Category must be one of: salary_slip, internship_confirmation, internship_completion. Quotation templates are managed in Quotation Master.',
      );
    }

    const sanitizedHtml = sanitizeTemplateHtml(cmd.content_html ?? '');
    if (!hasTemplateContent(sanitizedHtml)) {
      throw new TemplateValidationError('Template format is required. Add the content of the template before saving.');
    }

    const unknown = this.placeholders.findUnknownPlaceholders(cmd.category, sanitizedHtml);
    if (unknown.length > 0) {
      throw new TemplateValidationError(
        `Unknown placeholder(s) for category "${cmd.category}": ${unknown.join(', ')}`,
      );
    }

    const ts = Date.now().toString(36);
    const catShort = cmd.category.slice(0, 12);
    const maxSlugLen = Math.max(4, 50 - 4 - catShort.length - 1 - 1 - ts.length);
    const slug = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, maxSlugLen);
    const code = `tpl_${catShort}_${slug || 'tpl'}_${ts}`.slice(0, 50);

    return this.repo.create({
      code,
      name,
      category: cmd.category,
      purpose,
      description: cmd.description?.trim() || null,
      content_html: sanitizedHtml,
      is_active: cmd.is_active,
      created_by: adminId,
    });
  }

  async update(templateId: number, cmd: UpdateTemplateCommand, adminId: number): Promise<TemplateMasterItem> {
    const existing = await this.repo.findById(templateId);
    if (!existing) {
      throw new TemplateNotFoundError(`Template ${templateId} not found`);
    }

    if (cmd.name !== undefined && !cmd.name.trim()) {
      throw new TemplateValidationError('Template name cannot be empty');
    }
    if (cmd.purpose !== undefined && !cmd.purpose.trim()) {
      throw new TemplateValidationError('Template purpose cannot be empty');
    }
    if (cmd.category !== undefined && !isCreatableCategory(cmd.category)) {
      throw new TemplateValidationError(
        'Category must be one of: salary_slip, internship_confirmation, internship_completion',
      );
    }

    let sanitizedHtml: string | undefined;
    if (cmd.content_html !== undefined) {
      sanitizedHtml = sanitizeTemplateHtml(cmd.content_html);
      if (!hasTemplateContent(sanitizedHtml)) {
        throw new TemplateValidationError('Template format is required. Add the content of the template before saving.');
      }
    }

    const targetCategory =
      cmd.category && isCreatableCategory(cmd.category) ? cmd.category : existing.category;
    const htmlToCheck = sanitizedHtml ?? existing.content_html;
    const unknown = this.placeholders.findUnknownPlaceholders(targetCategory, htmlToCheck);
    if (unknown.length > 0) {
      throw new TemplateValidationError(
        `Unknown placeholder(s) for category "${targetCategory}": ${unknown.join(', ')}`,
      );
    }

    return this.repo.update(templateId, {
      name: cmd.name?.trim(),
      category: cmd.category && isCreatableCategory(cmd.category) ? cmd.category : undefined,
      purpose: cmd.purpose?.trim(),
      description: cmd.description !== undefined ? cmd.description?.trim() || null : undefined,
      content_html: sanitizedHtml,
      is_active: cmd.is_active,
      updated_by: adminId,
    });
  }

  async activate(templateId: number, adminId: number): Promise<TemplateMasterItem> {
    const existing = await this.repo.findById(templateId);
    if (!existing) throw new TemplateNotFoundError(`Template ${templateId} not found`);
    // Templates saved empty before the format was checked must be filled in before they can be used
    if (existing.category !== 'quotation' && !hasTemplateContent(existing.content_html)) {
      throw new TemplateValidationError('This template has no format yet. Edit it and add the content before activating it.');
    }
    return this.repo.setActive(templateId, true, adminId);
  }

  async deactivate(templateId: number, adminId: number): Promise<TemplateMasterItem> {
    const existing = await this.repo.findById(templateId);
    if (!existing) throw new TemplateNotFoundError(`Template ${templateId} not found`);
    return this.repo.setActive(templateId, false, adminId);
  }

  async softDelete(templateId: number, adminId: number): Promise<void> {
    const existing = await this.repo.findById(templateId);
    if (!existing) throw new TemplateNotFoundError(`Template ${templateId} not found`);
    await this.repo.softDelete(templateId, adminId);
  }
}
