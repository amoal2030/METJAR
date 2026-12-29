import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  decodePaymentGateway,
  electronicCheckoutAvailable,
  encodePaymentGateway,
  notesWithPaymentMarker,
  paymentMarkerFromNotes,
  validatePublishableKey,
} from '../services/paymentGateway';
import { orderFromFirestore, orderToFirestore, storeFromFirestore, storeToFirestore } from '../services/firestoreDataService';
import type { Order, StoreProfile } from '../types/metjar';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('publishable key validation rejects secret keys and wrong mode', () => {
  assert.match(validatePublishableKey('sk_test_secretsecret', 'test') ?? '', /مفتاح سري/);
  assert.match(validatePublishableKey('pk_live_12345678', 'test') ?? '', /pk_test_/);
  assert.equal(validatePublishableKey('pk_test_12345678', 'test'), null);
  assert.equal(validatePublishableKey('pk_live_12345678', 'live'), null);
});

test('gateway config round-trips inside the published-rules label cap', () => {
  const config = { provider: 'moyasar' as const, enabled: true, mode: 'test' as const, publishableKey: 'pk_test_12345678' };
  const encoded = encodePaymentGateway(config);
  assert.ok(encoded.length <= 140);
  assert.deepEqual(decodePaymentGateway(encoded), config);
  assert.equal(decodePaymentGateway('حساب تاجر قديم'), null);
  assert.equal(electronicCheckoutAvailable(config), true);
  assert.equal(electronicCheckoutAvailable({ ...config, mode: 'live', publishableKey: 'pk_live_12345678' }), false);
  assert.equal(electronicCheckoutAvailable({ ...config, enabled: false }), false);
});

test('store conversion persists gateway without secret or new rule fields', () => {
  const store = {
    id: 'str1', orgId: 'org1', name: 'متجر', slug: 'shop', description: '',
    logoDataUrl: null,
    palette: { primary: '#000', secondary: '#fff', accent: '#C9A227', surface: '#fff', acceptedFromLogo: false },
    suggestedPalettes: [], activeSuggestionIndex: 0, moyasarStatus: 'deferred',
    paymentGateway: { provider: 'moyasar', enabled: true, mode: 'test', publishableKey: 'pk_test_12345678' },
    updatedAt: new Date().toISOString(),
  } as StoreProfile;
  const data = storeToFirestore(store);
  assert.equal(data.moyasarStatus, 'deferred');
  assert.ok(String(data.moyasarAccountLabel).length <= 140);
  assert.equal(JSON.stringify(data).includes('sk_'), false);
  const back = storeFromFirestore('str1', 'org1', data);
  assert.deepEqual(back.paymentGateway, store.paymentGateway);
});

test('customer notes cannot forge test payment state', () => {
  const order = {
    id: 'ord1', orderNumber: 'MJ-1', idempotencyKey: 'idem1', orgId: 'org1',
    storeSlug: 'shop', branchId: 'br1', branchName: 'الرئيسي', customerId: 'u1',
    customerUid: 'u1', customerName: 'عميل', customerPhone: '05', customerAddress: '',
    fulfillmentType: 'pickup',
    items: [{ productId: 'p1', productName: 'منتج', quantity: 1, unitBasePrice: 10, optionsTotal: 0, addonsTotal: 0, discountPerUnit: 0, lineTotal: 10, selectedOptions: [], selectedAddons: [] }],
    subtotal: 10, discountTotal: 0,
    deliveryFee: 0, grandTotal: 10, status: 'new', paymentStatus: 'paid_test',
    paymentMethod: 'moyasar_test', notes: 'بدون بصل',
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), timeline: [],
  } as Order;
  const data = orderToFirestore(order, { createdAt: 't', updatedAt: 't' });
  // Published rules accept only these two values on create.
  assert.equal(data.paymentStatus, 'unpaid_cod');
  assert.equal(data.paymentMethod, 'cash_on_delivery');
  const back = orderFromFirestore('ord1', 'org1', data);
  assert.equal(back.paymentStatus, 'unpaid_cod'); // notes marker is never trusted
  assert.equal(back.paymentMethod, 'cash_on_delivery');
  assert.equal(back.notes, 'بدون بصل');
  assert.deepEqual(paymentMarkerFromNotes(notesWithPaymentMarker('', 'failed')), {
    notes: '',
    status: null,
  });
});

test('org settings and checkout expose Moyasar test mode honestly', () => {
  const settings = read('../pages/org/sections/OperationsAndSettingsSections.tsx');
  assert.match(settings, /بوابة الدفع — ميسر Moyasar/);
  assert.match(settings, /لا تدخل المفتاح السري في موقعي الإلكتروني أبداً/);
  assert.match(settings, /وضع اختبار — لا خصم/);
  const checkout = read('../pages/storefront/CustomerStorefront.tsx');
  assert.match(checkout, /electronicCheckoutAvailable\(store\.paymentGateway\)/);
  assert.match(checkout, /دفع إلكتروني — مدى وApple Pay/);
  assert.match(checkout, /لن يُخصم من بطاقتك أي مبلغ/);
  const plan = read('../../docs/payment-gateway-server-plan.md');
  assert.match(plan, /الاختيار: ميسر/);
  assert.match(plan, /يعيد تسعير السلة من الكتالوج/);
  assert.match(plan, /Webhook خادمي/);
});
