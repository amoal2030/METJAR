import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertOrderTotalsConsistent,
  orderDocumentId,
  orderNumberForDocumentId,
  orderToFirestore,
} from '../services/firestoreDataService';
import {
  allowedOrderTransitions,
  isValidOrderTransition,
} from '../services/orderStatus';
import { Order } from '../types/metjar';

function sampleOrder(overrides: Partial<Order> = {}): Order {
  const id = orderDocumentId('uid_customer_1', 'idem_abc123def456');
  return {
    id,
    orderNumber: orderNumberForDocumentId(id),
    idempotencyKey: 'idem_abc123def456',
    orgId: 'org_1',
    storeSlug: 'borost',
    branchId: 'br_1',
    branchName: 'الفرع الرئيسي',
    customerId: 'uid_customer_1',
    customerUid: 'uid_customer_1',
    customerName: 'عميل',
    customerPhone: '0500000000',
    customerAddress: '',
    fulfillmentType: 'pickup',
    items: [
      {
        productId: 'prd_1',
        productName: 'برستد',
        quantity: 2,
        unitBasePrice: 20,
        optionsTotal: 5,
        addonsTotal: 0,
        discountPerUnit: 2.5,
        lineTotal: 45,
        selectedOptions: [{ groupName: 'الحجم', choiceLabel: 'كبير', priceDelta: 5 }],
        selectedAddons: [],
      },
    ],
    subtotal: 50,
    discountTotal: 5,
    deliveryFee: 0,
    grandTotal: 45,
    status: 'new',
    paymentStatus: 'unpaid_cod',
    paymentMethod: 'cash_on_delivery',
    notes: '',
    createdAt: '2026-12-20T12:00:00.000Z',
    updatedAt: '2026-12-20T12:00:00.000Z',
    timeline: [
      {
        status: 'new',
        timestamp: '2026-12-20T12:00:00.000Z',
        actorName: 'عميل',
        actorRole: 'customer',
        note: '',
      },
    ],
    ...overrides,
  };
}

test('order document id derives from uid + idempotency key (retry-safe, customer-isolated)', () => {
  const a = orderDocumentId('uid_1', 'idem_key12345');
  assert.equal(a, orderDocumentId('uid_1', 'idem_key12345'));
  assert.notEqual(a, orderDocumentId('uid_2', 'idem_key12345'));
  assert.notEqual(a, orderDocumentId('uid_1', 'idem_other999'));
  assert.match(a, /^[a-zA-Z0-9_-]+$/);
  assert.ok(a.length <= 128);
  assert.throws(() => orderDocumentId('', 'idem_key12345'));
  assert.throws(() => orderDocumentId('uid_1', '!!!'));
});

test('order number derives from document id, stable and non-colliding across customers', () => {
  const n1 = orderNumberForDocumentId(orderDocumentId('uid_1', 'idem_key12345'));
  assert.equal(n1, orderNumberForDocumentId(orderDocumentId('uid_1', 'idem_key12345')));
  assert.match(n1, /^MJ-[A-Z0-9]{8}$/);
  const numbers = new Set(
    Array.from({ length: 500 }, (_, i) =>
      orderNumberForDocumentId(orderDocumentId(`uid_${i}`, `idem_key${i}xyz`))
    )
  );
  assert.equal(numbers.size, 500);
});

test('orderToFirestore emits exactly the rules hasOnly key set, COD only', () => {
  const doc = orderToFirestore(sampleOrder(), { createdAt: 'SERVER_TS', updatedAt: 'SERVER_TS' });
  assert.deepEqual(Object.keys(doc).sort(), [
    'branchId', 'branchName', 'createdAt', 'customerAddress', 'customerId',
    'customerName', 'customerPhone', 'customerUid', 'deliveryFee',
    'discountTotal', 'fulfillmentType', 'grandTotal', 'idempotencyKey',
    'items', 'notes', 'orderNumber', 'orgId', 'paymentMethod',
    'paymentStatus', 'status', 'storeSlug', 'subtotal', 'timeline', 'updatedAt',
  ]);
  assert.equal(doc.createdAt, 'SERVER_TS');
  assert.equal(doc.updatedAt, 'SERVER_TS');
  assert.equal(doc.status, 'new');
  assert.equal(doc.paymentStatus, 'unpaid_cod');
  assert.equal(doc.paymentMethod, 'cash_on_delivery');
  assert.equal(doc.customerId, doc.customerUid);
});

test('orderToFirestore caps every rules length limit (POS cart 39, notes 84)', () => {
  // محمد 2026-12-29 18:15: two-line 39 SAR POS cart, notes 84
  // chars, denied at create. 84 is under the rules notes cap of
  // 500, so notes were not the condition — but no sent field may
  // ever exceed its cap in the worst case either.
  const long = 'ط'.repeat(900);
  const doc = orderToFirestore(sampleOrder({
    storeSlug: long, branchName: long, customerName: long,
    customerPhone: '0'.repeat(90), customerAddress: long,
    notes: `[pos:cash|no-shift|sale] كاشير موقعي الإلكتروني — محمد الكامل — دفع نقدي عند الكاشير ${long}`,
    items: [{
      productId: 'prd_0dac55c8-ce4', productName: long, quantity: 1,
      unitBasePrice: 11, optionsTotal: 0, addonsTotal: 0,
      discountPerUnit: 0, lineTotal: 11,
      selectedOptions: [{ groupName: long, choiceLabel: long, priceDelta: 0 }],
      selectedAddons: [{ groupName: long, itemLabel: long, price: 0 }],
    }, {
      productId: 'prd_2', productName: 'صنف ثانٍ', quantity: 1,
      unitBasePrice: 28, optionsTotal: 0, addonsTotal: 0,
      discountPerUnit: 0, lineTotal: 28, selectedOptions: [], selectedAddons: [],
    }],
    subtotal: 39, discountTotal: 0, deliveryFee: 0, grandTotal: 39,
  }), { createdAt: 'SERVER_TS', updatedAt: 'SERVER_TS' });
  assert.ok(String(doc.storeSlug).length <= 80);
  assert.ok(String(doc.branchName).length <= 120);
  assert.ok(String(doc.customerName).length <= 120);
  assert.ok(String(doc.customerPhone).length <= 32);
  assert.ok(String(doc.customerAddress).length <= 300);
  assert.ok(String(doc.notes).length <= 500);
  assert.match(String(doc.notes), /^\[pos:cash\|no-shift\|sale\]/);
  const items = doc.items as Array<Record<string, unknown>>;
  assert.ok(String(items[0].productName).length <= 200);
  const opts = items[0].selectedOptions as Array<Record<string, unknown>>;
  assert.ok(String(opts[0].groupName).length <= 200);
  assert.ok(String(opts[0].choiceLabel).length <= 200);
});

test('inconsistent totals are rejected before any write', () => {
  assert.doesNotThrow(() => assertOrderTotalsConsistent(sampleOrder()));
  assert.throws(() => assertOrderTotalsConsistent(sampleOrder({ grandTotal: 1 })));
  assert.throws(() => assertOrderTotalsConsistent(sampleOrder({ discountTotal: 60, grandTotal: 0 })));
  assert.throws(() =>
    assertOrderTotalsConsistent(
      sampleOrder({
        items: [{ ...sampleOrder().items[0], lineTotal: 10 }],
        subtotal: 15,
        discountTotal: 5,
        grandTotal: 10,
      })
    )
  );
  assert.throws(() => assertOrderTotalsConsistent(sampleOrder({ deliveryFee: 15, grandTotal: 60 })));
  assert.throws(() => assertOrderTotalsConsistent(sampleOrder({ items: [] })));
});

test('order lifecycle transitions: pickup vs delivery, terminal states locked', () => {
  assert.deepEqual(allowedOrderTransitions('new', 'pickup'), ['confirming', 'cancelled']);
  assert.ok(isValidOrderTransition('preparing', 'ready_for_pickup', 'pickup'));
  assert.ok(!isValidOrderTransition('preparing', 'out_for_delivery', 'pickup'));
  assert.ok(isValidOrderTransition('preparing', 'out_for_delivery', 'delivery'));
  assert.ok(!isValidOrderTransition('preparing', 'ready_for_pickup', 'delivery'));
  assert.ok(!isValidOrderTransition('new', 'completed', 'pickup'));
  assert.ok(!isValidOrderTransition('completed', 'cancelled', 'pickup'));
  assert.ok(!isValidOrderTransition('cancelled', 'confirming', 'delivery'));
  assert.ok(!isValidOrderTransition('out_for_delivery', 'cancelled', 'delivery'));
});

test('rules mirror the lifecycle and COD-only payment, with the re-pricing limit documented', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /function isValidOrderTransition\(fromStatus, toStatus, fulfillmentType\)/);
  assert.match(rules, /data\.paymentStatus == 'unpaid_cod'/);
  assert.match(rules, /data\.paymentMethod == 'cash_on_delivery'/);
  assert.match(rules, /data\.customerId == data\.customerUid/);
  assert.match(rules, /Authoritative server re-pricing \(Cloud Functions \/ Blaze\) is required/);
  // Tenant/branch isolation stays in the read/update rules.
  assert.match(rules, /existing\(\)\.customerUid == request\.auth\.uid/);
  assert.match(rules, /employeeAssignedToBranch\(orgId, existing\(\)\.branchId\)/);
});

test('POS sale path: denied pre-read of a new order falls through to create; lifecycle walk chains the created order', () => {
  const service = fs.readFileSync(path.resolve(process.cwd(), 'src/services/firestoreDataService.ts'), 'utf8');
  // getDoc on a not-yet-created order is permission-denied for an
  // unverified manager; saveCustomerOrder must not die there.
  assert.match(service, /firebaseErrorCode\(error\) !== 'permission-denied'\) \{\s*throw tagErrorStage\(error, 'قراءة الطلب قبل الإنشاء'\)/);
  const context = fs.readFileSync(path.resolve(process.cwd(), 'src/contexts/PlatformContext.tsx'), 'utf8');
  assert.match(context, /knownOrder && knownOrder\.id === orderId/);
  const pos = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/org/sections/PosSection.tsx'), 'utf8');
  assert.match(pos, /current = await updateOrderStatus\(org\.id, order\.id, 'confirming', 'بيع كاشير', current\)/);
  assert.match(pos, /current = await updateOrderStatus\(org\.id, order\.id, 'completed', 'بيع كاشير — استلم العميل', current\)/);
});
