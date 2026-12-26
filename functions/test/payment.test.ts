import assert from 'node:assert/strict';
import test from 'node:test';
import {
  constantTimeEqual,
  decryptValue,
  encryptValue,
  refundAmountHalalas,
  repriceOrder,
  subscriptionLocked,
  validateSecretKey,
  verifyMoyasarPayment,
} from '../src/core';
import { MoyasarClient } from '../src/moyasar';

const master = Buffer.alloc(32, 7).toString('base64');

test('organization secret is AES-GCM encrypted and tampering fails', () => {
  const encrypted = encryptValue('sk_test_123456789', master, 'metjar-payment-secret:org1');
  assert.equal(JSON.stringify(encrypted).includes('sk_test'), false);
  assert.equal(decryptValue(encrypted, master, 'metjar-payment-secret:org1'), 'sk_test_123456789');
  assert.throws(() => decryptValue({ ...encrypted, ciphertext: Buffer.from('tampered').toString('base64') }, master, 'metjar-payment-secret:org1'));
  assert.throws(() => decryptValue(encrypted, master, 'metjar-payment-secret:org2'));
});

test('secret key mode and webhook token checks are strict', () => {
  assert.equal(validateSecretKey('sk_test_12345678', 'test'), 'sk_test_12345678');
  assert.throws(() => validateSecretKey('pk_test_12345678', 'test'));
  assert.throws(() => validateSecretKey('sk_live_12345678', 'test'));
  assert.equal(constantTimeEqual('token-1234567890', 'token-1234567890'), true);
  assert.equal(constantTimeEqual('token-1234567890', 'token-1234567891'), false);
  assert.equal(constantTimeEqual('', ''), false);
});

test('expired subscription locks, legacy organization does not', () => {
  const now = new Date('2026-12-26T20:00:00Z');
  assert.equal(subscriptionLocked({ status: 'active', createdAt: '2026-01-01T00:00:00Z' }, now), false);
  assert.equal(subscriptionLocked({
    status: 'active', createdAt: '2026-12-26T16:00:00Z',
    subscriptionEndsAt: '2026-12-26T19:00:00Z',
  }, now), true);
  assert.equal(subscriptionLocked({ status: 'suspended', createdAt: '2026-01-01T00:00:00Z' }, now), true);
});

function catalog() {
  return {
    branches: [
      { id: 'br1', name: 'الرئيسي', status: 'open', supportsPickup: true, supportsDelivery: true, deliveryFee: 15, createdAt: '2026-01-01T00:00:00Z' },
      { id: 'br2', name: 'الثاني', status: 'open', supportsPickup: true, supportsDelivery: false, deliveryFee: 20, createdAt: '2026-01-02T00:00:00Z' },
    ],
    products: [{
      id: 'p1', name: 'برجر', basePrice: 20, isAvailable: true, isVisibleInStore: true,
      optionGroupIds: ['size'], addonGroupIds: ['extras'],
    }],
    optionGroups: [{
      id: 'size', name: 'الحجم', required: true, minSelect: 1, maxSelect: 1,
      choices: [{ id: 'large', label: 'كبير', priceDelta: 5 }],
    }],
    addonGroups: [{
      id: 'extras', name: 'إضافات', minSelect: 0, maxSelect: 0,
      items: [{ id: 'cheese', label: 'جبن', price: 3 }],
    }],
    overrides: [],
    offers: [{
      id: 'offer1', isActive: true, discountType: 'percentage', discountValue: 10,
      discountScope: 'base_and_options', scopeType: 'all_products', productIds: [], branchIds: [],
      startDate: '', endDate: '',
    }],
  };
}

test('server repricing uses catalog, options, add-ons, offer and delivery fee only', () => {
  const data = catalog();
  const priced = repriceOrder({
    orgId: 'org1', branch: data.branches[0], branches: data.branches,
    fulfillmentType: 'delivery',
    cartItems: [{ productId: 'p1', quantity: 2, selectedOptionChoices: { size: 'large' }, selectedAddonIds: { extras: ['cheese'] } }],
    products: data.products, optionGroups: data.optionGroups, addonGroups: data.addonGroups,
    overrides: data.overrides, offers: data.offers,
    now: new Date('2026-12-26T20:00:00Z'),
  });
  // (20 + 5 + 3) * 90% * 2 + 15 delivery = 65.40 SAR.
  assert.equal(priced.subtotal, 56);
  assert.equal(priced.discountTotal, 5.6);
  assert.equal(priced.deliveryFee, 15);
  assert.equal(priced.grandTotal, 65.4);
  assert.equal(priced.amountHalalas, 6540);
});

test('extra branch is empty until explicitly synced and unavailable product is rejected', () => {
  const data = catalog();
  assert.throws(() => repriceOrder({
    orgId: 'org1', branch: data.branches[1], branches: data.branches,
    fulfillmentType: 'pickup',
    cartItems: [{ productId: 'p1', quantity: 1, selectedOptionChoices: { size: 'large' }, selectedAddonIds: {} }],
    products: data.products, optionGroups: data.optionGroups, addonGroups: data.addonGroups,
    overrides: data.overrides, offers: data.offers,
  }), /غير متاح/);
});

test('fetched Moyasar payment must match org, order, amount and currency', () => {
  const payment = {
    id: 'pay1', status: 'paid', amount: 6540, currency: 'SAR', refunded: 0,
    metadata: { metjar_org_id: 'org1', metjar_order_id: 'ord1' },
  };
  assert.equal(verifyMoyasarPayment(payment, {
    orgId: 'org1', orderId: 'ord1', amountHalalas: 6540, currency: 'SAR', mode: 'test',
  }).paid, true);
  assert.throws(() => verifyMoyasarPayment({ ...payment, amount: 100 }, {
    orgId: 'org1', orderId: 'ord1', amountHalalas: 6540, currency: 'SAR', mode: 'test',
  }), /لا يطابق/);
  assert.throws(() => verifyMoyasarPayment(payment, {
    orgId: 'org2', orderId: 'ord1', amountHalalas: 6540, currency: 'SAR', mode: 'test',
  }), /لا تخص/);
});

test('refund is capped at the remaining paid amount', () => {
  assert.equal(refundAmountHalalas({ paidHalalas: 6540, alreadyRefundedHalalas: 1000 }), 5540);
  assert.equal(refundAmountHalalas({ amountSar: 10.5, paidHalalas: 6540, alreadyRefundedHalalas: 0 }), 1050);
  assert.throws(() => refundAmountHalalas({ amountSar: 100, paidHalalas: 6540, alreadyRefundedHalalas: 0 }));
});

test('Moyasar client creates locked intent and refunds with secret auth only server-side', async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const client = new MoyasarClient('sk_test_12345678', async (url, init = {}) => {
    calls.push({ url, init });
    return new Response(JSON.stringify(
      url.endsWith('/payment_intents')
        ? { id: 'intent1', client_secret: 'pi_secret_123', expires_at: '2026-12-26T21:00:00Z' }
        : { id: 'pay1', status: 'refunded', refunded: 1000 }
    ), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  const intent = await client.createPaymentIntent({
    amountHalalas: 6540, currency: 'SAR', description: 'Order',
    callbackUrl: 'https://example.test/store/shop',
    metadata: { metjar_org_id: 'org1', metjar_order_id: 'ord1' },
  });
  assert.equal(intent.id, 'intent1');
  assert.equal(calls[0].url, 'https://api.moyasar.com/v1/payment_intents');
  assert.match(String((calls[0].init.headers as any).Authorization), /^Basic /);
  assert.equal(JSON.parse(String(calls[0].init.body)).amount, 6540);
  await client.refundPayment('pay1', 1000);
  assert.equal(calls[1].url, 'https://api.moyasar.com/v1/payments/pay1/refund');
  assert.equal(JSON.parse(String(calls[1].init.body)).amount, 1000);
});
