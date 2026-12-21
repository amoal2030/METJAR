import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkoutEligibility, ORDER_PERMISSION_DENIED_AR } from '../services/checkoutGuard';
import { addCartLine } from '../services/storefrontLogic';
import { mapFirebaseErrorToArabic } from '../services/firebaseErrors';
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
