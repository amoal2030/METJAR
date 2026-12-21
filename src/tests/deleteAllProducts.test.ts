import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { allProductsDeletePlan } from '../services/firestoreDataService';
import type { Offer } from '../types/metjar';

// Guard for "حذف كل المنتجات" (2026-12-21): the manager needs to wipe
// a garbled import before re-importing the menu. The button must only
// appear when products exist, deletion must go through the portalled
// confirmation naming the count, and the Firestore plan must delete
// every product plus its branch overrides and rewrite linked offers —
// with the same per-doc permissions as single-product delete, so no
// new rules are required.

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('delete-all plan deletes every product and override, rewrites offers', () => {
  const offer: Offer = {
    id: 'ofr_1',
    orgId: 'org_1',
    title: 'عرض',
    description: '',
    discountType: 'percentage',
    discountValue: 10,
    discountScope: 'base_only',
    scopeType: 'products_group',
    productIds: [],
    branchIds: [],
    startDate: '2026-12-21',
    endDate: '2026-12-31',
    isActive: true,
    createdAt: '2026-12-21T00:00:00.000Z',
  };
  const plan = allProductsDeletePlan('org_1', ['p1', 'p2', 'p3'], ['ov1', 'ov2'], [offer]);
  assert.deepEqual(plan.deletes, [
    ['organizations', 'org_1', 'branchOverrides', 'ov1'],
    ['organizations', 'org_1', 'branchOverrides', 'ov2'],
    ['organizations', 'org_1', 'products', 'p1'],
    ['organizations', 'org_1', 'products', 'p2'],
    ['organizations', 'org_1', 'products', 'p3'],
  ]);
  assert.equal(plan.writes.length, 1);
  assert.deepEqual(plan.writes[0].path, ['organizations', 'org_1', 'offers', 'ofr_1']);
  assert.deepEqual(plan.writes[0].data.productIds, []);
});

test('delete-all button shows count, confirms with count, no delete without confirm', () => {
  const ui = read('../pages/org/sections/CatalogAndMarketingSections.tsx');
  assert.match(ui, /حذف كل المنتجات \(\$\{products\.length\}\)/);
  assert.match(ui, /products\.length > 0 && \(/);
  assert.match(ui, /نعم، احذف الكل نهائياً/);
  assert.match(ui, /الحذف نهائي ولا يمكن التراجع عنه/);
  // Deletion is only wired inside the confirmation's run callback.
  assert.match(ui, /run: async \(\) => \{[\s\S]*?deleteAllProducts\(org\.id\)/);
  assert.match(ui, /disabled=\{deletingAll\}/);
  assert.match(ui, /جاري حذف كل المنتجات/);
});

test('context enforces manager / products.manage and Arabic failure', () => {
  const ctx = read('../contexts/PlatformContext.tsx');
  assert.match(ctx, /const deleteAllProducts = async \(orgId: string\): Promise<number>/);
  assert.match(ctx, /requireRole\(\['organization_manager', 'employee'\], orgId\)/);
  assert.match(ctx, /deleteAllProductsDoc\(orgId, productIds, overrideIds, updatedOffers\)/);
  assert.match(ctx, /تعذّر حذف كل المنتجات/);
  // Local list clears only for this org after Firestore succeeds.
  assert.match(ctx, /products: prev\.products\.filter\(\(pr\) => pr\.orgId !== orgId\)/);
});

test('confirmation modal supports the delete-all labels and stays portalled', () => {
  const modal = read('../components/common/ConfirmDeleteModal.tsx');
  assert.match(modal, /confirmLabel\?: string/);
  assert.match(modal, /pending\.confirmLabel \?\?/);
  assert.match(modal, /from '\.\/Modal'/);
});
