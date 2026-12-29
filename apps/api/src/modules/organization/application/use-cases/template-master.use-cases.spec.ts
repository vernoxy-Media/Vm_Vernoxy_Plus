import { TemplateMasterUseCases } from './template-master.use-cases';
import {
  TemplateMasterItem,
  TemplateNotFoundError,
  TemplateValidationError,
} from '../../domain/entities/template-master';
import { TemplateMasterRepositoryPort } from '../ports/template-master.repository.port';

function makeRepo(overrides: Partial<TemplateMasterRepositoryPort> = {}): jest.Mocked<TemplateMasterRepositoryPort> {
  return {
    list: jest.fn().mockResolvedValue({ items: [], total: 0 }),
    findById: jest.fn().mockResolvedValue(null),
    create: jest.fn(),
    update: jest.fn(),
    setActive: jest.fn(),
    softDelete: jest.fn(),
    ...overrides,
  } as jest.Mocked<TemplateMasterRepositoryPort>;
}

const sampleTemplate: TemplateMasterItem = {
  template_id: 10,
  code: 'tpl_salary_slip_std_1',
  name: 'Standard Salary Slip',
  category: 'salary_slip',
  category_label: 'Salary Slip',
  purpose: 'Monthly salary slip',
  description: null,
  content_html: '<div>{{employee_name}}</div>',
  is_active: true,
  is_readonly: false,
  editor_url: null,
  created_at: '2026-12-26T00:00:00.000Z',
  updated_at: null,
};

describe('TemplateMasterUseCases', () => {
  it('returns only the 4 predefined US-02 categories', () => {
    const uc = new TemplateMasterUseCases(makeRepo());
    const cats = uc.getCategories();
    expect(cats.map((c) => c.key)).toEqual([
      'quotation',
      'salary_slip',
      'internship_confirmation',
      'internship_completion',
    ]);
    expect(cats.find((c) => c.key === 'quotation')?.is_creatable).toBe(false);
  });

  it('rejects creating a template under quotation or arbitrary categories', async () => {
    const uc = new TemplateMasterUseCases(makeRepo());
    await expect(
      uc.create(
        {
          name: 'Bad',
          category: 'quotation',
          purpose: 'Test',
          content_html: '<p>Hi</p>',
          is_active: true,
        },
        1,
      ),
    ).rejects.toThrow(TemplateValidationError);

    await expect(
      uc.create(
        {
          name: 'Bad',
          category: 'custom_category',
          purpose: 'Test',
          content_html: '<p>Hi</p>',
          is_active: true,
        },
        1,
      ),
    ).rejects.toThrow(TemplateValidationError);
  });

  it.each(['', '<p></p>', '<p>&nbsp;</p><p><br></p>', '<table><tbody><tr><td><p></p></td></tr></tbody></table>', '<script>evil()</script>'])(
    'refuses a format with nothing to print: %s',
    async (content_html) => {
      const repo = makeRepo({ findById: jest.fn().mockResolvedValue(sampleTemplate) });
      const uc = new TemplateMasterUseCases(repo);
      await expect(
        uc.create({ name: 'Slip', category: 'salary_slip', purpose: 'Monthly', content_html, is_active: true }, 1),
      ).rejects.toThrow('Template format is required');
      await expect(uc.update(10, { content_html }, 1)).rejects.toThrow('Template format is required');
      expect(repo.create).not.toHaveBeenCalled();
      expect(repo.update).not.toHaveBeenCalled();
    },
  );

  it('does not activate an old template that was saved empty', async () => {
    const repo = makeRepo({ findById: jest.fn().mockResolvedValue({ ...sampleTemplate, content_html: '<p></p>', is_active: false }) });
    await expect(new TemplateMasterUseCases(repo).activate(10, 1)).rejects.toThrow('no format yet');
    expect(repo.setActive).not.toHaveBeenCalled();
  });

  it('sanitizes HTML on create and strips scripts/event handlers', async () => {
    const repo = makeRepo({
      create: jest.fn().mockImplementation(async (input) => ({
        ...sampleTemplate,
        name: input.name,
        content_html: input.content_html,
      })),
    });
    const uc = new TemplateMasterUseCases(repo);

    const created = await uc.create(
      {
        name: 'Intern Letter',
        category: 'internship_confirmation',
        purpose: 'Confirm internship',
        content_html: '<div onclick="alert(1)"><script>evil()</script><p>Hello {{employee_name}}</p></div>',
        is_active: true,
      },
      7,
    );

    expect(repo.create).toHaveBeenCalledTimes(1);
    const savedHtml = repo.create.mock.calls[0][0].content_html;
    expect(savedHtml).not.toContain('<script');
    expect(savedHtml).not.toContain('onclick');
    expect(savedHtml).toContain('<p>Hello {{employee_name}}</p>');
    expect(created.content_html).toBe(savedHtml);
  });

  it('lists templates with search, category, status, and pagination', async () => {
    const repo = makeRepo({
      list: jest.fn().mockResolvedValue({ items: [sampleTemplate], total: 25 }),
    });
    const uc = new TemplateMasterUseCases(repo);
    const res = await uc.list({
      search: 'Salary',
      category: 'salary_slip',
      status: 'active',
      page: 2,
      limit: 10,
    });

    expect(repo.list).toHaveBeenCalledWith({
      search: 'Salary',
      category: 'salary_slip',
      status: 'active',
      page: 2,
      limit: 10,
    });
    expect(res.total).toBe(25);
    expect(res.total_pages).toBe(3);
  });

  it('throws TemplateNotFoundError on missing template for activate/deactivate/softDelete', async () => {
    const uc = new TemplateMasterUseCases(makeRepo());
    await expect(uc.activate(999, 1)).rejects.toThrow(TemplateNotFoundError);
    await expect(uc.deactivate(999, 1)).rejects.toThrow(TemplateNotFoundError);
    await expect(uc.softDelete(999, 1)).rejects.toThrow(TemplateNotFoundError);
  });

  it('blocks saving a template with unknown placeholders', async () => {
    const repo = makeRepo();
    const uc = new TemplateMasterUseCases(repo);

    await expect(
      uc.create(
        {
          name: 'Invalid Placeholder Slip',
          category: 'salary_slip',
          purpose: 'Test',
          content_html: '<p>{{employee_name}} {{unknown_var}}</p>',
          is_active: true,
        },
        1,
      ),
    ).rejects.toThrow(TemplateValidationError);
    expect(repo.create).not.toHaveBeenCalled();
  });
});
