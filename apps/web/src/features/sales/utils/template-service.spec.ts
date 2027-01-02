import { test } from 'node:test';
import assert from 'node:assert/strict';
import { templatesForService } from './template-service';

const t = (id: number, service_type: string) => ({ id, service_type });
const services = ['CRM Development', 'SEO'];
const ids = (rows: Array<{ id: number }>) => rows.map((r) => r.id);

test('offers the templates of the chosen service, whatever the capital letters', () => {
  assert.deepEqual(ids(templatesForService([t(1, 'crm development '), t(2, 'SEO')], 'CRM Development', services)), [1]);
});
test('a template of a service that no longer exists is offered for every service, after its own templates', () => {
  const all = [t(1, 'Custom Software / ERP / CRM'), t(2, 'SEO')];
  assert.deepEqual(ids(templatesForService(all, 'SEO', services)), [2, 1]);
  assert.deepEqual(ids(templatesForService(all, 'CRM Development', services)), [1]);
});
test('nothing is offered before a service is chosen', () => {
  assert.deepEqual(templatesForService([t(1, 'SEO')], ' ', services), []);
});
