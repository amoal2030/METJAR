import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkoutEligibility, posSaleEligibility, ORDER_PERMISSION_DENIED_AR, POS_PERMISSION_DENIED_AR } from '../services/checkoutGuard';
import { addCartLine } from '../services/storefrontLogic';
import { diagnosticSuffixAr, errorStageAr, mapFirebaseErrorToArabic, tagErrorStage } from '../services/firebaseErrors';
import { readFileSync } from 'node:fs';
import type { UserSession } from '../types/metjar';

const base: UserSession = {
  userId: 'u1', name: 'عميل', email: 'oalak2030@gmail.com',
  emailVerified: true, rawEmailVerified: false,
  signInProvider: 'password', providerIds: ['password', 'google.com'],
  role: 'customer', orgId: null, branchIds: [], permissions: [],
};

test('linked-Google but password sign-in unverified is blocked before submit', () => {
  const r = checkoutEligibility(base, 'org1');
  assert.equal(r.allowed, false);
  assert.equal(r.reason, 'unverified-email');
  assert.match(r.messageAr ?? '', /غير موثّق/);
});

test('current Google sign-in may order', () => {
  assert.equal(checkoutEligibility({ ...base, signInProvider: 'google.com' }, 'org1').allowed, true);
});

test('verified org manager of same org may order with password; other org may not', () => {
  const mgr = { ...base, rawEmailVerified: true, role: 'organization_manager' as const, orgId: 'org1' };
  assert.equal(checkoutEligibility(mgr, 'org1').allowed, true);
  assert.equal(checkoutEligibility(mgr, 'org2').allowed, false);
});

test('verified customer with password still needs Google', () => {
  const r = checkoutEligibility({ ...base, rawEmailVerified: true }, 'org1');
  assert.equal(r.allowed, false);
  assert.equal(r.reason, 'google-required');
});

test('same product twice merges into one line quantity 2', () => {
  const line = { id: 'a', productId: 'kl', quantity: 1, selectedOptionChoices: {}, selectedAddonIds: {} };
  const cart = addCartLine(addCartLine([], line), { ...line, id: 'b' });
  assert.equal(cart.length, 1);
  assert.equal(cart[0].quantity, 2);
  const other = addCartLine(cart, { ...line, id: 'c', selectedOptionChoices: { size: ['large'] } });
  assert.equal(other.length, 2);
});

test('permission error never surfaces raw English', () => {
  const msg = mapFirebaseErrorToArabic(new Error('Missing or insufficient permissions.'), 'بديل');
  assert.doesNotMatch(msg, /Missing or insufficient/);
  assert.match(ORDER_PERMISSION_DENIED_AR, /سلتك محفوظة/);
});

test('POS: org manager with unverified email may sell; customer guard still blocks him as customer', () => {
  const mgr = { ...base, role: 'organization_manager' as const, orgId: 'org1' };
  assert.equal(posSaleEligibility(mgr, 'org1', 'br1').allowed, true);
  assert.equal(checkoutEligibility(mgr, 'org1').allowed, false);
  assert.equal(posSaleEligibility(mgr, 'org2', 'br1').allowed, false);
});

test('POS: authorized employee on assigned branch may sell unverified; others may not', () => {
  const emp = { ...base, role: 'employee' as const, orgId: 'org1', branchIds: ['br1'], permissions: ['orders.update_status'] as never[] };
  assert.equal(posSaleEligibility(emp, 'org1', 'br1').allowed, true);
  assert.equal(posSaleEligibility(emp, 'org1', 'br2').allowed, false);
  assert.equal(posSaleEligibility({ ...emp, permissions: [] }, 'org1', 'br1').allowed, false);
  assert.equal(posSaleEligibility(base, 'org1', 'br1').allowed, false);
  assert.doesNotMatch(POS_PERMISSION_DENIED_AR, /بريدك موثّق|Google/);
});

test('POS denial diagnostic names the failing stage and Firebase code', () => {
  const denied = Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
  const staged = tagErrorStage(denied, 'إنشاء الطلب');
  assert.equal(errorStageAr(staged), 'إنشاء الطلب');
  assert.equal(
    diagnosticSuffixAr(staged),
    ' (مرحلة: إنشاء الطلب — رمز الخطأ: permission-denied)'
  );
  // Fallback stage from the cashier screen when the error is untagged.
  assert.equal(
    diagnosticSuffixAr(Object.assign(new Error('x'), { code: 'permission-denied' }), 'تأكيد الطلب'),
    ' (مرحلة: تأكيد الطلب — رمز الخطأ: permission-denied)'
  );
  assert.equal(diagnosticSuffixAr(new Error('x')), '');
});

test('POS sell path tags every await stage and read-back cannot fail a created sale', () => {
  const data = readFileSync(new URL('../services/firestoreDataService.ts', import.meta.url), 'utf8');
  assert.match(data, /tagErrorStage\(error, 'قراءة الطلب قبل الإنشاء'\)/);
  assert.match(data, /tagErrorStage\(error, 'إنشاء الطلب'\)/);
  assert.match(data, /Order read-back after create failed/);
  assert.match(data, /wrapped\.stageAr = 'تغيير حالة الطلب'/);
  const pos = readFileSync(new URL('../pages/org/sections/PosSection.tsx', import.meta.url), 'utf8');
  for (const stage of ['إنشاء طلب البيع', 'تأكيد الطلب', 'تجهيز الطلب', 'إكمال البيع']) {
    assert.ok(pos.includes(stage), stage);
  }
  assert.match(pos, /posSaleErrorToastAr\(err, stageAr\)/);
});
