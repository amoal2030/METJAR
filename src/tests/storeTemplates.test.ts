import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  PAID_STORE_TEMPLATES,
  TEMPLATE_PRICE_LABEL_AR,
  paidTemplateById,
  templateIdFromDetails,
  templateRequestDetails,
  templateStateFor,
  type TemplateRequestLike,
} from '../services/storeTemplates';

const req = (templateId: string, status: TemplateRequestLike['status'], createdAt = '2026-12-26T10:00:00Z'): TemplateRequestLike => ({
  kind: 'premium_template',
  details: `templateId=${templateId}; templateName=قالب`,
  status,
  createdAt,
});

test('paid gallery has named templates, no invented price', () => {
  assert.ok(PAID_STORE_TEMPLATES.length >= 3);
  assert.ok(PAID_STORE_TEMPLATES.every((t) => t.nameAr.length > 2));
  assert.equal(TEMPLATE_PRICE_LABEL_AR, 'السعر حسب القالب/التصميم');
  assert.ok(paidTemplateById('premium-royal')?.palette);
  assert.equal(paidTemplateById('custom-design')?.palette, null);
});

test('template state: selection alone never activates', () => {
  assert.equal(templateStateFor([], 'premium-royal'), 'available');
  assert.equal(templateStateFor([req('premium-royal', 'pending')], 'premium-royal'), 'awaiting_payment');
  assert.equal(templateStateFor([req('premium-royal', 'approved')], 'premium-royal'), 'awaiting_activation');
  assert.equal(templateStateFor([req('premium-royal', 'activated')], 'premium-royal'), 'active');
  assert.equal(templateStateFor([req('premium-royal', 'rejected')], 'premium-royal'), 'rejected');
  // Another template's activation does not activate this one.
  assert.equal(templateStateFor([req('premium-pearl', 'activated')], 'premium-royal'), 'available');
  // Latest request wins.
  assert.equal(
    templateStateFor(
      [req('premium-royal', 'rejected', '2026-12-26T09:00:00Z'), req('premium-royal', 'pending', '2026-12-26T11:00:00Z')],
      'premium-royal'
    ),
    'awaiting_payment'
  );
});

test('details round-trip carries template id within rules limits', () => {
  const template = PAID_STORE_TEMPLATES[0];
  const details = templateRequestDetails(template, 'ألوان هويتي');
  assert.equal(templateIdFromDetails(details), template.id);
  assert.ok(details.length <= 1000);
});

test('activation applies palette only from owner flow, rules untouched shape', () => {
  const service = readFileSync(new URL('../services/firestoreDataService.ts', import.meta.url), 'utf8');
  assert.match(service, /activateTemplateRequest/);
  assert.match(service, /saveStoreDoc\(\{ \.\.\.store, palette/);
  const org = readFileSync(
    new URL('../pages/org/sections/StoreAndBranchesSections.tsx', import.meta.url),
    'utf8'
  );
  assert.match(org, /معرض القوالب الممتازة/);
  assert.match(org, /لا يتفعّل ولا يراه عميلك إلا بعد الدفع وتفعيل صاحب مِتجار/);
  const admin = readFileSync(
    new URL('../pages/platform/PlatformAdminDashboard.tsx', import.meta.url),
    'utf8'
  );
  assert.match(admin, /اعتماد الدفع/);
  assert.match(admin, /تفعيل القالب للعميل/);
});
