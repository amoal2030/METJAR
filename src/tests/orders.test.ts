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

test('POS cart 11+28=39: missing product doc is re-saved before the sale, diagnostic first', async () => {
  // محمد 2026-12-29 18:23: «شاورما تست مع الجبن 11 + أصابع دجاج
  // عادي (7 قطع) 28 = 39» denied after the 18:22 rules publish,
  // while 11 alone and 11+20+10 sold from the same account/branch,
  // and the denial message showed no stage. The published bundle
  // DOES carry the diagnostic (verified in the live asset); it sat
  // after the long Arabic base, so a cropped toast hid it — the
  // stage now leads the message. The per-product create input is
  // the product document itself (exists(products/{id})): a product
  // cached locally with a missing Firestore doc shows sellable yet
  // denies creation, so the sale preflight re-saves it first.
  const { ensureSaleProductDocs } = await import('../services/firestoreDataService');
  const { verifyAndBuildOrderPricing } = await import('../services/pricingEngine');
  const base = {
    orgId: 'org_39', description: '', imageDataUrl: null, categoryId: 'cat_1',
    isAvailable: true, isVisibleInStore: true, optionGroupIds: [], addonGroupIds: [],
    createdAt: '2026-12-29T00:00:00.000Z',
  };
  const cheese = { ...base, id: 'prd_cheese39', name: 'شاورما تست مع الجبن', basePrice: 11 };
  const fingers = { ...base, id: 'prd_fingers39', name: 'أصابع دجاج عادي (7 قطع)', basePrice: 28 };
  const branch39 = {
    id: 'br_39', orgId: 'org_39', name: 'مجد', address: '', phone: '0500000000',
    workingHours: '', status: 'open' as const, supportsPickup: true,
    supportsDelivery: false, deliveryFee: 0, createdAt: base.createdAt,
  };
  const priced = verifyAndBuildOrderPricing({
    orgId: 'org_39', branch: branch39, fulfillmentType: 'pickup',
    cartItems: [
      { productId: cheese.id, quantity: 1, selectedOptionChoices: {}, selectedAddonIds: {} },
      { productId: fingers.id, quantity: 1, selectedOptionChoices: {}, selectedAddonIds: {} },
    ],
    products: [cheese, fingers], optionGroups: [], addonGroups: [],
    overrides: [], offers: [], branches: [branch39],
  });
  assert.deepEqual(priced.items.map((i) => i.lineTotal), [11, 28]);
  assert.equal(priced.subtotal, 39);
  assert.equal(priced.grandTotal, 39);
  // Cheese doc present, fingers doc missing: only fingers is healed.
  const saved: string[] = [];
  const healed = await ensureSaleProductDocs([cheese, fingers], {
    exists: async (p) => p.id === cheese.id,
    save: async (p) => { saved.push(p.id); },
  });
  assert.deepEqual(healed, [fingers.id]);
  assert.deepEqual(saved, [fingers.id]);
  // Second sale in the session: verified docs cost no reads/writes.
  let reads = 0;
  const healedAgain = await ensureSaleProductDocs([cheese, fingers], {
    exists: async () => { reads += 1; return true; },
    save: async () => { throw new Error('must not save'); },
  });
  assert.deepEqual(healedAgain, []);
  assert.equal(reads, 0);
  // Wiring + diagnostic-first + legacy product-id rules.
  const context = fs.readFileSync(path.resolve(process.cwd(), 'src/contexts/PlatformContext.tsx'), 'utf8');
  assert.match(context, /if \(input\.posSale\) \{\s*await ensureSaleProductDocs\(/);
  assert.match(context, /diagnosticSuffixAr\(error, 'إنشاء الطلب'\)\.trim\(\)\} \$\{base\}/);
  const pos = fs.readFileSync(path.resolve(process.cwd(), 'src/pages/org/sections/PosSection.tsx'), 'utf8');
  assert.match(pos, /showToast\(posSaleErrorToastAr\(err, stageAr\), 'error'\)/);
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /function isValidLegacyDocId\(id\)/);
  assert.match(rules, /allow get: if isValidLegacyDocId\(productId\)/);
  assert.match(rules, /allow create: if isValidLegacyDocId\(productId\)/);
});

test('POS denial is session-shaped, not cart-shaped: legacy branchIds and platform admin', async () => {
  // محمد 2026-12-29 18:26: same denial in incognito, carts
  // 11+30=41 (two lines) and شاورما تست مع الجبن ×2=22 (one line,
  // qty 2), notes 84 chars in every failure. Quantity rules allow
  // int 1..999 and notes cap is 500 in the single isValidOrderCreate
  // (no per-branch notes cap), and the idempotency key/order id are
  // freshly generated per attempt — none can explain it. What is
  // constant is the SESSION: creation succeeds via the verified-
  // staff branch, then the lifecycle walk needs
  // employeeAssignedToBranch/canPosSell, which required
  // branchIds is list while the session reads a missing/non-list
  // branchIds as [] = all branches. Rules now mirror the session.
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf8');
  assert.match(rules, /function userBranchAllowed\(branchId\)/);
  assert.match(rules, /!\(userDoc\(\)\.get\('branchIds', \[\]\) is list\)/);
  assert.match(rules, /function employeeAssignedToBranch\(orgId, branchId\) \{\s*return isOrgEmployee\(orgId\) && userBranchAllowed\(branchId\);/);
  assert.doesNotMatch(rules, /userDoc\(\)\.branchIds is list/);
  // Quantity/notes/idempotency bounds as documented above.
  assert.match(rules, /data\.items\[0\]\.quantity is int && data\.items\[0\]\.quantity >= 1 && data\.items\[0\]\.quantity <= 999/);
  assert.match(rules, /data\.notes is string && data\.notes\.size\(\) <= 500/);
  // Platform owner viewing the org: eligibility, lifecycle, rules.
  const { posSaleEligibility } = await import('../services/checkoutGuard');
  const adminSession = {
    userId: 'uid_admin', name: 'محمد الكامل', email: 'amoal2030@gmail.com',
    emailVerified: true, rawEmailVerified: true, signInProvider: 'password',
    providerIds: ['password'], role: 'platform_admin' as const, orgId: null,
    branchIds: [], permissions: [],
  };
  assert.equal(posSaleEligibility(adminSession, 'org_1', 'br_1').allowed, true);
  assert.match(rules, /isPlatformAdmin\(\) && incoming\(\)\.fulfillmentType == 'pickup' && isPosOrderNotes\(incoming\(\)\.notes\)/);
  const context = fs.readFileSync(path.resolve(process.cwd(), 'src/contexts/PlatformContext.tsx'), 'utf8');
  assert.match(context, /requireRole\(\['organization_manager', 'employee', 'platform_admin'\], orgId\)/);
});

test('POS total breakage 18:35: preflight never blocks sale; every error leads with stage+code; full shape simulation', async () => {
  // محمد 2026-12-29: sales succeeded 17:11/17:50/18:02/18:13, then
  // EVERY sale failed from 18:15 — even «شاورما تست» 10 alone —
  // and the failure message carried no diagnostic. The preflight
  // shipped in 0656fd6 threw before order creation when a product
  // read/heal was denied, outside the create diagnostic. It is now
  // best-effort: order-create rules alone decide.
  const { ensureSaleProductDocs, orderToFirestore } = await import('../services/firestoreDataService');
  const { posSaleErrorToastAr, tagErrorStage } = await import('../services/firebaseErrors');
  const { verifyAndBuildOrderPricing } = await import('../services/pricingEngine');
  const { posNotes } = await import('../services/groceryPos');
  const product = {
    id: 'prd_test10', orgId: 'org_10', name: 'شاورما تست', description: '',
    basePrice: 10, imageDataUrl: null, categoryId: 'cat_1', isAvailable: true,
    isVisibleInStore: true, optionGroupIds: [], addonGroupIds: [],
    createdAt: '2026-12-29T00:00:00.000Z',
  };
  const denied = () => Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' });
  // Read denied: no throw, nothing healed, sale proceeds to create.
  assert.deepEqual(await ensureSaleProductDocs([product], {
    exists: async () => { throw denied(); },
    save: async () => { throw new Error('must not save after denied read'); },
  }), []);
  // Missing doc + heal denied: still no throw.
  assert.deepEqual(await ensureSaleProductDocs([{ ...product, id: 'prd_test10b' }], {
    exists: async () => false,
    save: async () => { throw denied(); },
  }), []);
  // Every stage's error leads with (مرحلة: … — رمز الخطأ: …).
  for (const [stage, err] of [
    ['التحقق من أهلية البيع', new Error('بيع الكاشير يكون بحساب مدير المؤسسة.')],
    ['تسعير سلة البيع', tagErrorStage(new Error('اختر «الحجم» أولاً.'), 'تسعير سلة البيع')],
    ['إنشاء الطلب', tagErrorStage(denied(), 'إنشاء الطلب')],
    ['تأكيد الطلب', denied()],
  ] as const) {
    const toast = posSaleErrorToastAr(err, stage);
    assert.ok(toast.startsWith(`(مرحلة: ${stage}`), toast);
  }
  assert.match(posSaleErrorToastAr(tagErrorStage(denied(), 'إنشاء الطلب'), 'إنشاء طلب البيع'),
    /^\(مرحلة: إنشاء الطلب — رمز الخطأ: permission-denied\)/);
  // Full-path simulation: pricing -> order shape -> rules key set.
  const branch = {
    id: 'br_10', orgId: 'org_10', name: 'مجد', address: '', phone: '0500000000',
    workingHours: '', status: 'open' as const, supportsPickup: true,
    supportsDelivery: false, deliveryFee: 0, createdAt: product.createdAt,
  };
  const priced = verifyAndBuildOrderPricing({
    orgId: 'org_10', branch, fulfillmentType: 'pickup',
    cartItems: [{ productId: product.id, quantity: 1, selectedOptionChoices: {}, selectedAddonIds: {} }],
    products: [product], optionGroups: [], addonGroups: [], overrides: [],
    offers: [], branches: [branch],
  });
  const notes = posNotes({ payment: 'cash', shiftId: 'no-shift', kind: 'sale', ofOrder: '', cashier: 'محمد الكامل' }, 'دفع نقدي عند الكاشير');
  assert.match(notes, /^\[pos:(cash|card)\|[^|\]]+\|(sale|return)(\|[^\]]+)?\]/);
  const shape = orderToFirestore({
    id: 'ord_uid_pos_key', orderNumber: 'MJ-ABCD1234', idempotencyKey: 'pos_key12345',
    orgId: 'org_10', storeSlug: 'borost', branchId: branch.id, branchName: branch.name,
    customerId: 'uid_1', customerUid: 'uid_1', customerName: 'زبون الكاشير',
    customerPhone: '0500000000', customerAddress: '', fulfillmentType: 'pickup',
    items: priced.items, subtotal: priced.subtotal, discountTotal: priced.discountTotal,
    deliveryFee: priced.deliveryFee, grandTotal: priced.grandTotal, status: 'new',
    paymentStatus: 'unpaid_cod', paymentMethod: 'cash_on_delivery', notes,
    createdAt: product.createdAt, updatedAt: product.createdAt,
    timeline: [{ status: 'new', timestamp: product.createdAt, actorName: 'زبون الكاشير', actorRole: 'customer', note: 'بيع كاشير' }],
  }, { createdAt: 'ts', updatedAt: 'ts' });
  assert.deepEqual(Object.keys(shape).sort(), [
    'branchId', 'branchName', 'createdAt', 'customerAddress', 'customerId',
    'customerName', 'customerPhone', 'customerUid', 'deliveryFee', 'discountTotal',
    'fulfillmentType', 'grandTotal', 'idempotencyKey', 'items', 'notes', 'orderNumber',
    'orgId', 'paymentMethod', 'paymentStatus', 'status', 'storeSlug', 'subtotal',
    'timeline', 'updatedAt',
  ]);
  assert.equal(shape.grandTotal, 10);
});
