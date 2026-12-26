import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  isProductAvailableInBranch,
  primaryBranchId,
} from '../services/branchAvailability';
import { computeProductBranchPricing } from '../services/pricingEngine';
import {
  extraBranchRequestDetails,
  parseExtraBranchRequestDetails,
} from '../services/serviceRequests';
import { mapFirebaseErrorToArabic, sanitizeUserMessage } from '../services/firebaseErrors';
import type { Branch, Product } from '../types/metjar';

const src = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

const branch = (id: string, createdAt: string): Branch => ({
  id, orgId: 'org1', name: id, address: '', phone: '', workingHours: '09:00 - 23:00',
  status: 'open', supportsPickup: true, supportsDelivery: true, deliveryFee: 0, createdAt,
});
const product = {
  id: 'p1', orgId: 'org1', isAvailable: true, isVisibleInStore: true, basePrice: 10,
} as Product;

test('extra branch starts empty: no override means unavailable there', () => {
  const branches = [branch('main', '2026-01-01'), branch('extra', '2026-02-01')];
  assert.equal(primaryBranchId(branches), 'main');
  assert.equal(isProductAvailableInBranch({ product, branchId: 'main', branches, overrides: [] }), true);
  assert.equal(isProductAvailableInBranch({ product, branchId: 'extra', branches, overrides: [] }), false);
  // Explicit sync/enable is the only way in.
  const synced = [{
    id: 'extra__p1', orgId: 'org1', branchId: 'extra', productId: 'p1',
    isAvailable: true, customPrice: null, updatedAt: '2026-02-02',
  }];
  assert.equal(isProductAvailableInBranch({ product, branchId: 'extra', branches, overrides: synced }), true);
  const priced = computeProductBranchPricing({
    product, branchId: 'extra', branchIsPrimary: false, overrides: [], offers: [],
  });
  assert.equal(priced.isAvailableInBranch, false);
});

test('branch request details round-trip empty and sync choices', () => {
  const empty = parseExtraBranchRequestDetails(extraBranchRequestDetails({
    branchName: 'فرع النرجس', city: 'الرياض', syncSourceBranchId: '', syncSourceBranchName: '',
  }));
  assert.deepEqual(empty, {
    branchName: 'فرع النرجس', city: 'الرياض', syncSourceBranchId: '', syncSourceBranchName: '',
  });
  const synced = parseExtraBranchRequestDetails(extraBranchRequestDetails({
    branchName: 'مجد', city: '', syncSourceBranchId: 'br_main', syncSourceBranchName: 'بروستد',
  }));
  assert.equal(synced.syncSourceBranchId, 'br_main');
  assert.equal(synced.syncSourceBranchName, 'بروستد');
});

test('no self-approval anywhere in paid gates (محمد screenshots)', () => {
  const orgSections = src('../pages/org/sections/StoreAndBranchesSections.tsx');
  const autoImages = src('../components/org/AutoProductImagesModal.tsx');
  const context = src('../contexts/PlatformContext.tsx');
  for (const text of [orgSections, autoImages]) {
    assert.doesNotMatch(text, /وصلتني موافقة صاحب/);
    assert.doesNotMatch(text, /تم تفعيل طلبي من صاحب/);
    assert.doesNotMatch(text, /ownerApproved/);
    assert.doesNotMatch(text, /setActivated\(true\)/);
  }
  // Org can only request; owner creates/activates.
  assert.match(orgSections, /تسجيل طلب إضافة فرع/);
  assert.match(orgSections, /لا يوجد إنشاء فرع من حساب المؤسسة/);
  assert.match(autoImages, /status === 'activated'/);
  assert.match(autoImages, /'used'/);
  assert.match(context, /لا يمكن إنشاؤه من حساب المؤسسة/);
  const platform = src('../pages/platform/PlatformAdminDashboard.tsx');
  assert.match(platform, /إنشاء الفرع الآن بعد الدفع/);
  assert.match(platform, /تفعيل تشغيل الصور مرة واحدة/);
});

test('template gallery and self-customization sit at the top of store section', () => {
  const orgSections = src('../pages/org/sections/StoreAndBranchesSections.tsx');
  const heading = orgSections.indexOf('اختر قالباً');
  const gallery = orgSections.indexOf('PAID_STORE_TEMPLATES.map');
  const editor = orgSections.indexOf('خصّص الشكل الجاهز بنفسك إن أردت');
  const storeName = orgSections.indexOf('htmlFor="store-name"');
  assert.ok(heading > -1 && gallery > heading && editor > gallery);
  assert.ok(gallery < storeName, 'gallery must not be buried below store fields');
});

test('raw English Firebase errors never reach the user', () => {
  const msg = mapFirebaseErrorToArabic(
    new Error('Missing or insufficient permissions.'), 'تعذر الحفظ.');
  assert.doesNotMatch(msg, /Missing or insufficient/);
  assert.match(msg, /قواعد/);
  assert.doesNotMatch(sanitizeUserMessage('Missing or insufficient permissions.'), /Missing/);
  assert.equal(sanitizeUserMessage('تم الحفظ'), 'تم الحفظ');
});

test('prepared rules: owner-only activation, one-run consumption, admin overrides', () => {
  const rules = src('../../firestore.rules');
  assert.match(rules, /existing\(\)\.kind == 'auto_images'/);
  assert.match(rules, /incoming\(\)\.status == 'used'/);
  assert.match(rules, /match \/branchOverrides\/\{overrideId\}[\s\S]*?isPlatformAdmin\(\)/);
});
