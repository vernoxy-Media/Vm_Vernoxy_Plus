import type { TemplateCategoryKey } from '../hooks/use-template-master';

export type TemplateField = 'name' | 'category' | 'purpose' | 'content';
export type TemplateFormErrors = Partial<Record<TemplateField, string>>;

/** Top to bottom, so the first problem on the screen is the one that gets the focus. */
export const TEMPLATE_FIELD_ORDER: TemplateField[] = ['name', 'category', 'purpose', 'content'];

export const NAME_MAX = 150;
export const PURPOSE_MAX = 1000;

/**
 * True when the format has something to print. An empty editor still holds markup ("<p></p>", an empty table),
 * so the text is checked. The API applies the same rule (template-html.service.ts).
 */
export function hasTemplateContent(html: string): boolean {
  return (
    html
      .replace(/<[^>]*>/g, '')
      .replace(/&(?:nbsp|ensp|emsp|thinsp|zwnj|zwj|shy|#0*160|#x0*a0);/gi, '')
      .replace(/[\s\u00A0\u200B-\u200D\u2060\uFEFF]/g, '').length > 0
  );
}

export function validateTemplateForm(form: {
  name: string;
  category: TemplateCategoryKey | '';
  purpose: string;
  contentHtml: string;
}): TemplateFormErrors {
  const errors: TemplateFormErrors = {};
  if (!form.name.trim()) errors.name = 'Enter a template name.';
  if (!form.category) errors.category = 'Choose a category.';
  if (!form.purpose.trim()) errors.purpose = 'Describe what this template is for.';
  if (!hasTemplateContent(form.contentHtml)) {
    errors.content = 'Add the template format. Type the content or insert a placeholder.';
  }
  return errors;
}
