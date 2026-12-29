import { QuotationTemplateUseCases } from './quotation-template.use-cases';
import { QuotationTemplateRepositoryPort } from '../ports/quotation-template.repository.port';
import { SalesActor } from '../ports/sales-access-policy.port';
import {
  DEFAULT_ABOUT_US,
  DEFAULT_MAJOR_SERVICES,
  DEFAULT_SIGNATURE_BLOCK,
  DEFAULT_TERMS_AND_CONDITIONS,
  QuotationTemplate,
  QuotationTemplateSummary,
} from '../../domain/entities/quotation-template';
import { FieldValidationError, ForbiddenSalesError, NotFoundSalesError } from '../../domain/errors/sales.errors';

const admin: SalesActor = { emp_id: 1, is_admin: true, is_sales: true };
const salesUser: SalesActor = { emp_id: 2, is_admin: false, is_sales: true };

function makeRepo(): QuotationTemplateRepositoryPort {
  let seq = 1;
  let itemSeq = 1;
  const store = new Map<number, QuotationTemplate>();

  return {
    list: async ({ q, is_active }) => {
      return [...store.values()]
        .filter((t) => (is_active === undefined ? true : t.is_active === is_active))
        .filter((t) =>
          q ? [t.name, t.service_type, t.title].some((s) => s.toLowerCase().includes(q.toLowerCase())) : true,
        )
        .map(
          (t): QuotationTemplateSummary => ({
            template_id: t.template_id,
            name: t.name,
            service_type: t.service_type,
            title: t.title,
            is_active: t.is_active,
            item_count: t.items.length,
            created_at: t.created_at,
            updated_at: t.updated_at,
          }),
        );
    },
    get: async (id) => store.get(id) ?? null,
    create: async (input) => {
      const id = seq++;
      const t: QuotationTemplate = {
        template_id: id,
        name: input.name,
        service_type: input.service_type,
        title: input.title,
        about_us: input.about_us,
        major_services: input.major_services,
        system_overview: input.system_overview,
        key_highlights: input.key_highlights,
        objective: input.objective,
        terms_and_conditions: input.terms_and_conditions,
        signature_block: input.signature_block,
        is_active: input.is_active,
        item_count: input.items.length,
        created_at: new Date(),
        updated_at: null,
        items: input.items.map((it, idx) => ({
          item_id: itemSeq++,
          template_id: id,
          sr_no: idx + 1,
          service_name: it.service_name,
          description: it.description,
          key_features: it.key_features,
          unit: it.unit,
          amount: it.amount,
          amount_note: it.amount_note,
          sort_order: idx + 1,
        })),
      };
      store.set(id, t);
      return t;
    },
    update: async (id, input) => {
      const existing = store.get(id);
      if (!existing) return null;
      const updated: QuotationTemplate = {
        ...existing,
        ...input,
        item_count: input.items.length,
        updated_at: new Date(),
        items: input.items.map((it, idx) => ({
          item_id: itemSeq++,
          template_id: id,
          sr_no: idx + 1,
          service_name: it.service_name,
          description: it.description,
          key_features: it.key_features,
          unit: it.unit,
          amount: it.amount,
          amount_note: it.amount_note,
          sort_order: idx + 1,
        })),
      };
      store.set(id, updated);
      return updated;
    },
    duplicate: async (id) => {
      const src = store.get(id);
      if (!src) return null;
      const copyId = seq++;
      const copy: QuotationTemplate = {
        ...src,
        template_id: copyId,
        name: `${src.name} (Copy)`,
        is_active: true,
        items: src.items.map((it, idx) => ({ ...it, item_id: itemSeq++, template_id: copyId, sr_no: idx + 1 })),
      };
      store.set(copyId, copy);
      return copy;
    },
    setActive: async (id, isActive) => {
      const t = store.get(id);
      if (!t) return null;
      const next = { ...t, is_active: isActive, updated_at: new Date() };
      store.set(id, next);
      return next;
    },
    softDelete: async (id) => store.delete(id),
  };
}

describe('QuotationTemplateUseCases', () => {
  it('allows admin to create, list, get, update, duplicate, toggle, and soft-delete', async () => {
    const uc = new QuotationTemplateUseCases(makeRepo());
    const created = await uc.create(
      {
        name: 'Student Teacher Data Management System',
        service_type: 'Custom Software / ERP / CRM',
        title: 'Quotation For Student & Teacher Management System',
        about_us: DEFAULT_ABOUT_US,
        major_services: DEFAULT_MAJOR_SERVICES,
        items: [{ service_name: 'User & Role Management', unit: 'Each', amount: null, amount_note: 'Inclusive' }],
      },
      admin,
    );
    expect(created.template_id).toBe(1);
    expect(created.items).toHaveLength(1);

    const list = await uc.list({ q: 'Student' });
    expect(list).toHaveLength(1);
    expect(list[0].item_count).toBe(1);

    const dup = await uc.duplicate(1, admin);
    expect(dup.name).toBe('Student Teacher Data Management System (Copy)');

    const deactivated = await uc.setActive(1, false, admin);
    expect(deactivated.is_active).toBe(false);

    await uc.remove(dup.template_id, admin);
    await expect(uc.get(dup.template_id)).rejects.toThrow(NotFoundSalesError);
  });

  it('allows sales user to view but blocks all mutations on the server', async () => {
    const uc = new QuotationTemplateUseCases(makeRepo());
    const created = await uc.create(
      {
        name: 'ERP Template',
        service_type: 'ERP',
        title: 'Quotation for ERP',
        about_us: DEFAULT_ABOUT_US,
        major_services: DEFAULT_MAJOR_SERVICES,
        items: [],
      },
      admin,
    );

    expect(await uc.list({}, )).toHaveLength(1);
    expect((await uc.get(created.template_id)).name).toBe('ERP Template');
    expect(uc.defaults().about_us).toBe(DEFAULT_ABOUT_US);

    await expect(uc.create({ name: 'X', service_type: 'Y', title: 'Z', items: [] }, salesUser)).rejects.toThrow(ForbiddenSalesError);
    await expect(uc.update(created.template_id, { name: 'X', service_type: 'Y', title: 'Z', items: [] }, salesUser)).rejects.toThrow(ForbiddenSalesError);
    await expect(uc.duplicate(created.template_id, salesUser)).rejects.toThrow(ForbiddenSalesError);
    await expect(uc.setActive(created.template_id, false, salesUser)).rejects.toThrow(ForbiddenSalesError);
    await expect(uc.remove(created.template_id, salesUser)).rejects.toThrow(ForbiddenSalesError);
  });

  it('validates required template and item fields', async () => {
    const uc = new QuotationTemplateUseCases(makeRepo());
    await expect(
      uc.create(
        {
          name: '',
          service_type: '',
          title: '',
          items: [{ service_name: '', amount: -5 }],
        },
        admin,
      ),
    ).rejects.toThrow(FieldValidationError);
  });

  it('returns DEFAULT_TERMS_AND_CONDITIONS and DEFAULT_SIGNATURE_BLOCK from defaults() and fills blanks on save', async () => {
    const uc = new QuotationTemplateUseCases(makeRepo());
    const defs = uc.defaults();
    expect(defs.about_us).toBe(DEFAULT_ABOUT_US);
    expect(defs.terms_and_conditions).toBe(DEFAULT_TERMS_AND_CONDITIONS);
    expect(defs.terms_and_conditions).toContain('**1. Pricing & Taxes:**');
    expect(defs.terms_and_conditions).toContain('**11. Confidentiality:**');
    expect(defs.signature_block).toBe(DEFAULT_SIGNATURE_BLOCK);

    const created = await uc.create(
      {
        name: 'Custom Web Template',
        service_type: 'Website Design & Development',
        title: 'Quotation For Website',
        about_us: '   ',
        terms_and_conditions: '',
        signature_block: null,
        items: [],
      },
      admin,
    );

    expect(created.about_us).toBe(DEFAULT_ABOUT_US);
    expect(created.terms_and_conditions).toBe(DEFAULT_TERMS_AND_CONDITIONS);
    expect(created.signature_block).toBe(DEFAULT_SIGNATURE_BLOCK);
  });

  it('persists edits to one template without affecting other templates', async () => {
    const uc = new QuotationTemplateUseCases(makeRepo());
    const tplA = await uc.create(
      {
        name: 'Template A',
        service_type: 'ERP',
        title: 'Title A',
        items: [],
      },
      admin,
    );
    const tplB = await uc.create(
      {
        name: 'Template B',
        service_type: 'Marketing',
        title: 'Title B',
        items: [],
      },
      admin,
    );

    await uc.update(
      tplA.template_id,
      {
        name: 'Template A',
        service_type: 'ERP',
        title: 'Title A',
        about_us: 'Edited About Us A',
        terms_and_conditions: 'Edited Terms A',
        signature_block: 'Edited Signature A',
        items: [],
      },
      admin,
    );

    const reloadedA = await uc.get(tplA.template_id);
    const reloadedB = await uc.get(tplB.template_id);

    expect(reloadedA.about_us).toBe('Edited About Us A');
    expect(reloadedA.terms_and_conditions).toBe('Edited Terms A');
    expect(reloadedA.signature_block).toBe('Edited Signature A');

    expect(reloadedB.about_us).toBe(DEFAULT_ABOUT_US);
    expect(reloadedB.terms_and_conditions).toBe(DEFAULT_TERMS_AND_CONDITIONS);
    expect(reloadedB.signature_block).toBe(DEFAULT_SIGNATURE_BLOCK);
  });
});
