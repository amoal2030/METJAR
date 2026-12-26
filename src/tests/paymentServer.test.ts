import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  electronicCheckoutAvailable,
  paymentServerEnabled,
  serverCheckoutAvailable,
} from '../services/paymentGateway';
import { orderFromFirestore } from '../services/firestoreDataService';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('payment server flag defaults off and live checkout stays unavailable before deployment', () => {
  const live = { provider: 'moyasar' as const, enabled: true, mode: 'live' as const, publishableKey: 'pk_live_12345678' };
  const testMode = { provider: 'moyasar' as const, enabled: true, mode: 'test' as const, publishableKey: 'pk_test_12345678' };
  assert.equal(paymentServerEnabled({}), false);
  assert.equal(paymentServerEnabled({ VITE_PAYMENT_SERVER_ENABLED: 'false' }), false);
  assert.equal(paymentServerEnabled({ VITE_PAYMENT_SERVER_ENABLED: 'true' }), true);
  assert.equal(electronicCheckoutAvailable(live, false), false);
  assert.equal(electronicCheckoutAvailable(testMode, false), true);
  assert.equal(serverCheckoutAvailable(live, false), false);
  assert.equal(serverCheckoutAvailable(live, true), true);
  assert.equal(serverCheckoutAvailable(testMode, true), true);
});

test('server-written Moyasar order fields survive Firestore conversion', () => {
  const order = orderFromFirestore('ord1', 'org1', {
    orderNumber: 'MJ-12345678', idempotencyKey: 'idem1', storeSlug: 'shop',
    branchId: 'br1', branchName: 'الرئيسي', customerId: 'u1', customerUid: 'u1',
    customerName: 'عميل', customerPhone: '05', customerAddress: '',
    fulfillmentType: 'pickup', items: [], subtotal: 10, discountTotal: 0,
    deliveryFee: 0, grandTotal: 10, status: 'new',
    paymentStatus: 'partially_refunded', paymentMethod: 'moyasar',
    paymentProvider: 'moyasar', paymentId: 'pay1', paymentMode: 'live',
    paymentAttemptId: 'att1', amountHalalas: 1000,
    refundedHalalas: 250, refundedAmount: 2.5,
    notes: '', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), timeline: [],
  });
  assert.equal(order.paymentStatus, 'partially_refunded');
  assert.equal(order.paymentMethod, 'moyasar');
  assert.equal(order.paymentId, 'pay1');
  assert.equal(order.refundedAmount, 2.5);
});

test('prepared server, UI gate, webhook verification and refund paths exist', () => {
  const functionsIndex = read('../../functions/src/index.ts');
  assert.match(functionsIndex, /createPaymentIntent/);
  assert.match(functionsIndex, /repriceOrder/);
  assert.match(functionsIndex, /subscriptionLocked/);
  assert.match(functionsIndex, /constantTimeEqual\(body\.secret_token/);
  assert.match(functionsIndex, /fetchPayment\(paymentId\)/);
  assert.match(functionsIndex, /refundMoyasarPayment/);
  assert.match(functionsIndex, /requireOrgManager/);
  assert.match(functionsIndex, /paymentSecrets/);
  assert.doesNotMatch(functionsIndex, /source:\s*\{[^}]*creditcard/);

  const checkout = read('../pages/storefront/CustomerStorefront.tsx');
  assert.match(checkout, /serverCheckoutAvailable\(store\.paymentGateway\)/);
  assert.match(checkout, /createServerPayment/);
  assert.match(checkout, /verifyServerPayment/);
  assert.match(checkout, /وضع اختبار بوابة ميسر: لن يُخصم/);

  const settings = read('../pages/org/sections/OperationsAndSettingsSections.tsx');
  assert.match(settings, /saveMoyasarSecretOnServer/);
  assert.match(settings, /refundServerPayment/);
  assert.match(settings, /لا تدخل المفتاح السري الآن/);

  const rules = read('../../firestore.rules');
  assert.match(rules, /match \/paymentSecrets\/\{orgId\} \{\s+allow read, write: if false;/);
  assert.match(rules, /match \/paymentAttempts\/\{attemptId\} \{\s+allow read, write: if false;/);
  assert.match(rules, /data\.paymentStatus == 'unpaid_cod'/);
});
