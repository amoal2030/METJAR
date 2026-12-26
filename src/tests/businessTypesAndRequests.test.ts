import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  bannerAppliesToBranch,
  productBarcode,
  resolveBusinessType,
  stripBarcodeMarker,
  withBarcodeMarker,
} from '../services/businessTypes';
import {
  AUTO_IMAGES_FEE_SAR,
  autoImagesRequestUrl,
  branchRequestUrl,
  extraBranchFeeSar,
  premiumTemplateRequestUrl,
} from '../services/serviceRequests';

test('business types resolve Arabic labels with the right shape', () => {
  assert.equal(resolveBusinessType('بوفية').barcode, false);
  assert.equal(resolveBusinessType('بقالة').barcode, true);
  assert.equal(resolveBusinessType('سوبرماركت').id, 'grocery');
  assert.equal(resolveBusinessType('مخبز وحلويات').customOrder, true);
  assert.equal(resolveBusinessType('صيدلية').barcode, true);
  const hospital = resolveBusinessType('مستشفى');
  assert.equal(hospital.appointments, true);
  assert.equal(resolveBusinessType('مطعم / مقهى').id, 'restaurant');
  assert.equal(resolveBusinessType('شيء آخر').id, 'general');
  assert.equal(resolveBusinessType('').id, 'general');
});

test('barcode marker round-trips and never shows raw', () => {
  const desc = withBarcodeMarker('حليب طازج', '6281007023465');
  assert.equal(productBarcode(desc), '6281007023465');
  assert.equal(stripBarcodeMarker(desc), 'حليب طازج');
  assert.equal(withBarcodeMarker(desc, ''), 'حليب طازج');
  assert.equal(productBarcode('بلا باركود'), '');
});

test('banner branch scope: branch target only there, others everywhere', () => {
  assert.equal(bannerAppliesToBranch({ targetType: 'branch', targetId: 'b1' }, 'b1'), true);
  assert.equal(bannerAppliesToBranch({ targetType: 'branch', targetId: 'b1' }, 'b2'), false);
  assert.equal(bannerAppliesToBranch({ targetType: 'none', targetId: '' }, 'b2'), true);
  assert.equal(bannerAppliesToBranch({ targetType: 'product', targetId: 'p1' }, 'b2'), true);
});

test('extra branch fee follows the approved plan literally', () => {
  assert.equal(extraBranchFeeSar('starter'), 49);
  assert.equal(extraBranchFeeSar('business'), 49);
  assert.equal(extraBranchFeeSar('professional'), 39);
  assert.equal(extraBranchFeeSar('enterprise'), null);
});

test('paid requests go to platform WhatsApp with price and no payment claim', () => {
  const branch = decodeURIComponent(
    branchRequestUrl({ orgName: 'طعمية جاد', planId: 'professional', branchName: 'فرع النور', city: 'الدمام', currentBranches: 2 })
  );
  assert.match(branch, /wa\.me\/966541821068/);
  assert.match(branch, /39 ر\.س شهرياً/);
  assert.match(branch, /فارغاً بلا منتجات/);
  const images = decodeURIComponent(autoImagesRequestUrl({ orgName: 'طعمية جاد', productCount: 188 }));
  assert.equal(AUTO_IMAGES_FEE_SAR, 5);
  assert.match(images, /5 ر\.س/);
  assert.match(images, /قراءات قاعدة البيانات اليومية/);
  const template = decodeURIComponent(
    premiumTemplateRequestUrl({ orgName: 'طعمية جاد', kind: 'premium' })
  );
  assert.match(template, /السعر حسب التصميم/);
});

test('prepared rules add serviceRequests/barcode/banner scope, unpublished', () => {
  const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  assert.match(rules, /match \/serviceRequests\/\{reqId\}/);
  assert.match(rules, /'extra_branch', 'auto_images', 'premium_template', 'custom_template'/);
  assert.match(rules, /'barcode'/);
  assert.match(rules, /'branchIds'/);
  assert.match(rules, /ai-studio-aleqfal/);
});

import { PLAN_LIMITS, activeProductCount, exceedsProductLimit, orgLimits, planUpgradeRequestUrl } from '../services/planLimits';
import type { Organization, Product } from '../types/metjar';

const baseOrg = (over: Partial<Organization> = {}): Organization => ({
  id: 'org1', name: 'مؤسسة', slug: 'org1', status: 'active', businessType: 'مطعم',
  createdAt: '', managerId: 'm1', currency: 'SAR', defaultDeliveryFee: 0, taxPercent: 0, ...over,
});
const prod = (id: string, active = true): Product => ({
  id, orgId: 'org1', name: id, description: '', imageDataUrl: null, basePrice: 1,
  categoryId: 'c1', isAvailable: active, isVisibleInStore: active,
  optionGroupIds: [], addonGroupIds: [], createdAt: '',
});

test('plan product limits are the approved 500/3000/10000/by agreement', () => {
  assert.deepEqual(
    [PLAN_LIMITS.starter.products, PLAN_LIMITS.business.products, PLAN_LIMITS.professional.products, PLAN_LIMITS.enterprise.products],
    [500, 3000, 10000, null]
  );
  assert.deepEqual(
    [PLAN_LIMITS.starter.branches, PLAN_LIMITS.business.branches, PLAN_LIMITS.professional.branches],
    [1, 3, 5]
  );
  assert.deepEqual(
    [PLAN_LIMITS.starter.employees, PLAN_LIMITS.business.employees, PLAN_LIMITS.professional.employees],
    [2, 10, 25]
  );
});

test('only active products count; owner override wins; enterprise unlimited', () => {
  const org = baseOrg({ productLimit: 2 });
  const products = [prod('a'), prod('b'), prod('c', false)];
  assert.equal(activeProductCount(products, 'org1'), 2);
  assert.equal(exceedsProductLimit(org, products, { isAvailable: true, isVisibleInStore: true }), true);
  assert.equal(exceedsProductLimit(org, products, { id: 'a', isAvailable: true, isVisibleInStore: true }), false);
  assert.equal(exceedsProductLimit(org, products, { isAvailable: false, isVisibleInStore: true }), false);
  assert.equal(orgLimits(baseOrg({ planId: 'enterprise' })).products, null);
  assert.equal(orgLimits(baseOrg()).products, 500);
});

test('upgrade request names current and next plan prices, no invented add-on price', () => {
  const url = decodeURIComponent(planUpgradeRequestUrl({
    orgName: 'طعمية جاد', currentPlanId: 'starter', activeProducts: 500, limit: 500,
  }));
  assert.match(url, /باقة البداية \(99 ر\.س شهرياً\)/);
  assert.match(url, /باقة الأعمال \(249 ر\.س شهرياً\)/);
  assert.match(url, /زيادة منتجات مدفوعة/);
});
