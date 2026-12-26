import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  groupAddonGroups,
  groupOptionGroups,
  overridesForProductScope,
  productAvailableBranchIds,
  productScopeFromAvailability,
  productScopeLabelAr,
} from '../services/productBranchScope';
import type { Branch, ProductAddonGroup, ProductOptionGroup } from '../types/metjar';

const branch = (id: string, name: string, createdAt: string): Branch => ({
  id, orgId: 'org_1', storeId: 'str_1', name, address: '', city: '', phone: '',
  latitude: null, longitude: null, mapsUrl: '', openingTime: '09:00', closingTime: '23:00',
  isOpen: true, supportsDelivery: true, supportsPickup: true, deliveryFee: 0,
  minOrderAmount: 0, deliveryRadiusKm: 0, createdAt,
} as unknown as Branch);
const branches = [branch('br_a', 'مشوار', '2026-01-01'), branch('br_b', 'بروستد', '2026-01-02'), branch('br_c', 'مجد', '2026-01-03')];

test('product scope: one branch = available there only, off elsewhere', () => {
  const overrides = overridesForProductScope({
    orgId: 'org_1', productId: 'prd_1', branches, scope: 'br_b', existing: [], now: '2026-12-26',
  });
  assert.deepEqual(overrides.map((o) => [o.branchId, o.isAvailable]),
    [['br_a', false], ['br_b', true], ['br_c', false]]);
  assert.deepEqual(productAvailableBranchIds({ product: { id: 'prd_1', orgId: 'org_1' }, branches, overrides }), ['br_b']);
  assert.equal(productScopeLabelAr({ product: { id: 'prd_1', orgId: 'org_1' }, branches, overrides }), 'فرع بروستد فقط');
  assert.equal(productScopeFromAvailability(['br_b'], branches), 'br_b');
});

test('product scope: all branches = available everywhere, custom price kept', () => {
  const existing = [{ id: 'legacy1', orgId: 'org_1', branchId: 'br_a', productId: 'prd_1', isAvailable: false, customPrice: 12, updatedAt: 'x' }];
  const overrides = overridesForProductScope({
    orgId: 'org_1', productId: 'prd_1', branches, scope: 'all', existing, now: '2026-12-26',
  });
  assert.ok(overrides.every((o) => o.isAvailable));
  assert.equal(overrides[0].id, 'legacy1');
  assert.equal(overrides[0].customPrice, 12);
  assert.equal(productScopeLabelAr({ product: { id: 'prd_1', orgId: 'org_1' }, branches, overrides }), 'كل الفروع');
});

test('option groups: dozens of identical «الحجم» merge into one with values', () => {
  const mk = (id: string): ProductOptionGroup => ({
    id, orgId: 'org_1', name: 'الحجم', required: true, minSelect: 1, maxSelect: 1,
    choices: [
      { id: `${id}_s`, label: 'صغير', priceDelta: 0 },
      { id: `${id}_m`, label: 'وسط', priceDelta: 5 },
      { id: `${id}_l`, label: 'كبير', priceDelta: 10 },
    ],
  });
  const groups = Array.from({ length: 40 }, (_, i) => mk(`opt_${i}`));
  groups.push({ id: 'opt_spice', orgId: 'org_1', name: 'الحرارة', required: false, minSelect: 0, maxSelect: 1,
    choices: [{ id: 'c1', label: 'حار', priceDelta: 0 }] });
  const grouped = groupOptionGroups(groups);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].name, 'الحجم');
  assert.equal(grouped[0].valuesLabel, 'صغير / وسط / كبير');
  assert.equal(grouped[0].mergedCount, 40);
  assert.equal(grouped[0].ids.length, 40);
});

test('addon groups merge identically too', () => {
  const mk = (id: string): ProductAddonGroup => ({
    id, orgId: 'org_1', name: 'إضافات', minSelect: 0, maxSelect: 0,
    items: [{ id: `${id}_1`, label: 'جبن', price: 3 }],
  });
  const grouped = groupAddonGroups([mk('a1'), mk('a2'), mk('a3')]);
  assert.equal(grouped.length, 1);
  assert.equal(grouped[0].valuesLabel, 'جبن');
});

test('branch sync writes overrides individually, not one rejected batch', () => {
  const svc = readFileSync(new URL('../services/firestoreDataService.ts', import.meta.url), 'utf8');
  const fn = svc.slice(svc.indexOf('export async function saveBranchOverrideDocs'));
  const body = fn.slice(0, fn.indexOf('\nexport async function', 10));
  assert.match(body, /setDoc\(/);
  assert.doesNotMatch(body, /commitChunked|writeBatch/);
  assert.match(svc, /20 such document-access calls/);
});

test('template section: one numbered flow, no duplicated headings, preview reflects selection', () => {
  const ui = readFileSync(new URL('../pages/org/sections/StoreAndBranchesSections.tsx', import.meta.url), 'utf8');
  for (const step of ['اختر شكل متجرك', 'غيّر الألوان إن أردت', 'مجاني — يعمل الآن', 'ممتاز — بفلوس']) {
    assert.equal(ui.split(step).length - 1, 1, step);
  }
  for (const gone of ['معرض القوالب الممتازة', 'قالب متجرك وألوانه (العادي)', 'اختر قالب متجرك أولاً', 'خصّص قالبك بنفسك (متقدم']) {
    assert.ok(!ui.includes(gone), gone);
  }
  assert.match(ui, /previewPalette/);
  assert.match(ui, /يعمل بعد الدفع وتفعيل صاحب مِتجار/);
  // No self-activation anywhere in the template flow.
  assert.ok(!ui.includes('تم تفعيل طلبي'));
});

test('product form: branch scope selector and grouped options with search', () => {
  const ui = readFileSync(new URL('../pages/org/sections/CatalogAndMarketingSections.tsx', import.meta.url), 'utf8');
  assert.match(ui, /في أي فرع يتوفر هذا المنتج؟/);
  assert.match(ui, /كل الفروع/);
  assert.match(ui, /groupOptionGroups\(optionGroups\)/);
  assert.match(ui, /ابحث في الخيارات/);
  assert.match(ui, /branchScope,/);
});

test('simple wording: one request-and-pay button, plain states (محمد: سهل الاستخدام)', () => {
  const ui = readFileSync(new URL('../pages/org/sections/StoreAndBranchesSections.tsx', import.meta.url), 'utf8');
  const images = readFileSync(new URL('../components/org/AutoProductImagesModal.tsx', import.meta.url), 'utf8');
  // One clear button per paid gate; no separate record + WhatsApp pair.
  assert.match(ui, /اطلب وادفع واتساب/);
  assert.ok(!ui.includes('تسجيل طلب إضافة فرع'));
  assert.ok(!ui.includes('إكمال الدفع واتساب مع صاحب مِتجار'));
  assert.match(images, /اطلب وادفع واتساب/);
  assert.ok(!images.includes('اطلب التفعيل واتساب'));
  // Plain states a non-technical owner understands in seconds.
  for (const label of ['يعمل الآن', 'بانتظار الدفع', 'بانتظار تفعيل صاحب مِتجار']) {
    assert.ok(ui.includes(label) || images.includes(label), label);
  }
  const templates = readFileSync(new URL('../services/storeTemplates.ts', import.meta.url), 'utf8');
  assert.match(templates, /يعمل الآن/);
  assert.match(templates, /بانتظار تفعيل صاحب مِتجار/);
});
