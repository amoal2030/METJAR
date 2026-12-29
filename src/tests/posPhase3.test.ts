import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  parsePosMarker, posNotes, withCostTaxMarkers, withStockMarkers,
} from '../services/groceryPos';
import {
  CASHIER_ONLY_PERMISSIONS, CASHIER_ONLY_SECTIONS, computePosPhase3Report,
  couponFormError, couponUses, creditAccounts, decodePosSettings,
  discountNeedsPin, encodePosSettings, evaluateCoupon, evaluateRedeem,
  expensesTotal, findCouponByHash, generateCouponCode, hashCouponCode,
  hashManagerPin, isCashierOnly, loyaltyBalance, loyaltyNoteSuffix,
  normalizeCouponCode, parseLoyaltyMarker, parseShiftExpenses,
  phoneKey, pinFormatError, pointsForAmount, varianceLabelAr,
  verifyManagerPin, zClosing, DEFAULT_POS_SETTINGS, type PosCoupon,
} from '../services/posPhase3';
import { orderReceiptLines } from '../services/posCashier';
import { verifyAndBuildOrderPricing } from '../services/pricingEngine';
import { employeeHomeVisibility } from '../services/employeeAccess';
import {
  customerToFirestore, shiftRecordToFirestore,
} from '../services/firestoreDataService';
import type { Branch, Order, Product } from '../types/metjar';

const branch: Branch = {
  id: 'br_1', orgId: 'org_1', name: 'الرئيسي', address: 'الرياض',
  phone: '0500000000', workingHours: '9-23', status: 'open',
  supportsPickup: true, supportsDelivery: true, deliveryFee: 10,
  createdAt: '2026-12-19T10:00:00.000Z',
};
const product = (id: string, basePrice: number, description = ''): Product => ({
  id, orgId: 'org_1', name: id, description, imageDataUrl: null,
  basePrice, categoryId: 'cat_1', isAvailable: true, isVisibleInStore: true,
  optionGroupIds: [], addonGroupIds: [], createdAt: '2026-12-19T10:00:00.000Z',
});
const order = (patch: Partial<Order>): Order => ({
  id: 'ord_1', orderNumber: 'MJ-AAAA1111', idempotencyKey: 'k1', orgId: 'org_1',
  storeSlug: 'store', branchId: 'br_1', branchName: 'الرئيسي',
  customerId: 'u1', customerUid: 'u1', customerName: 'سارة', customerPhone: '0555123456',
  customerAddress: '', fulfillmentType: 'pickup',
  items: [{
    productId: 'p1', productName: 'حليب', quantity: 2, unitBasePrice: 10,
    optionsTotal: 0, addonsTotal: 0, discountPerUnit: 0, lineTotal: 20,
    selectedOptions: [], selectedAddons: [],
  }],
  subtotal: 20, discountTotal: 0, deliveryFee: 0, grandTotal: 20,
  status: 'completed', paymentStatus: 'unpaid_cod', paymentMethod: 'cash_on_delivery',
  notes: '', createdAt: '2026-12-29T10:00:00.000Z', updatedAt: '2026-12-29T10:00:00.000Z',
  timeline: [{ status: 'new', timestamp: '2026-12-29T10:00:00.000Z', actorName: 'سارة', actorRole: 'customer', note: '' }],
  ...patch,
});
const money = (n: number) => `${n.toFixed(2)} ر.س`;
const coupon = (patch: Partial<PosCoupon> = {}): PosCoupon => ({
  id: 'cpn_1', label: 'خصم الافتتاح', codeHash: 'a'.repeat(64),
  type: 'percent', value: 10, minSubtotal: 0, maxUses: 0,
  startDate: '', endDate: '', isActive: true,
  createdAt: '2026-12-29T10:00:00.000Z', ...patch,
});

/* ---------------- settings round-trip ---------------- */

test('pos settings encode/decode round-trip with clamps', () => {
  const settings = {
    ...DEFAULT_POS_SETTINGS,
    vatNumber: '300000000000003', crNumber: '1010000000',
    invoiceSize: '58' as const, showQr: false, showTax: false,
    welcomeMessage: 'أهلاً بكم', returnPolicy: 'الاسترجاع خلال 7 أيام',
    discountLimitPercent: 5, loyaltyEnabled: true,
    coupons: [coupon()],
    uiFontScale: 9, uiButtonScale: 0.1,
  };
  const decoded = decodePosSettings(encodePosSettings(settings));
  assert.equal(decoded.vatNumber, '300000000000003');
  assert.equal(decoded.crNumber, '1010000000');
  assert.equal(decoded.invoiceSize, '58');
  assert.equal(decoded.showQr, false);
  assert.equal(decoded.showTax, false);
  assert.equal(decoded.coupons.length, 1);
  assert.equal(decoded.uiFontScale, 1.4);
  assert.equal(decoded.uiButtonScale, 0.85);
  assert.deepEqual(decodePosSettings('not json').coupons, []);
  assert.equal(decodePosSettings(null).invoiceSize, '80');
});

/* ---------------- shift expenses + Z ---------------- */

test('Z closing: expected cash subtracts expenses and refunds; variance signs', () => {
  const z = zClosing({
    openingCash: 200, cashSales: 500, cardSales: 300,
    cashReturns: 50, cardReturns: 20, expenses: 30,
    countedCash: 600, countedCard: 285,
  });
  assert.equal(z.expectedCash, 620);
  assert.equal(z.expectedCard, 280);
  assert.equal(z.cashVariance, -20);
  assert.equal(z.cardVariance, 5);
  assert.match(varianceLabelAr(z.cashVariance, money), /عجز/);
  assert.match(varianceLabelAr(z.cardVariance, money), /زيادة/);
  assert.equal(varianceLabelAr(0, money), 'مطابق تماماً');
  const expenses = parseShiftExpenses([
    { id: 'e1', at: 'x', amount: 12.5, reason: 'نثريات', byName: 'أحمد' },
    { id: 'e2', at: 'x', amount: -5, reason: 'bad', byName: '' },
    'junk',
  ]);
  assert.equal(expenses.length, 1);
  assert.equal(expensesTotal(expenses), 12.5);
});

/* ---------------- coupons ---------------- */

test('coupon code hashing is normalized and the code is never stored', async () => {
  const hash = await hashCouponCode(' welcome-10 ');
  assert.equal(hash, await hashCouponCode('WELCOME10'));
  assert.equal(normalizeCouponCode('wel come١٠'), 'WELCOME10');
  assert.equal(findCouponByHash([coupon({ codeHash: hash })], hash)?.id, 'cpn_1');
  assert.equal(generateCouponCode(() => 0).length, 8);
  assert.match(couponFormError({ code: 'ab', type: 'percent', value: 10, startDate: '', endDate: '' }), /قصير/);
  assert.match(couponFormError({ code: 'ABCD1234', type: 'percent', value: 150, startDate: '', endDate: '' }), /100/);
});

test('coupon evaluation: percent/fixed, min, dates, max uses, paused', () => {
  assert.equal(evaluateCoupon(coupon(), 200, 0, '2026-12-29').discount, 20);
  assert.equal(evaluateCoupon(coupon({ type: 'fixed', value: 30 }), 20, 0, '2026-12-29').discount, 20);
  assert.equal(evaluateCoupon(coupon({ minSubtotal: 100 }), 50, 0, '2026-12-29').ok, false);
  assert.equal(evaluateCoupon(coupon({ startDate: '2027-01-01' }), 200, 0, '2026-12-29').ok, false);
  assert.equal(evaluateCoupon(coupon({ endDate: '2026-12-01' }), 200, 0, '2026-12-29').ok, false);
  assert.equal(evaluateCoupon(coupon({ maxUses: 2 }), 200, 2, '2026-12-29').ok, false);
  assert.equal(evaluateCoupon(coupon({ isActive: false }), 200, 0, '2026-12-29').ok, false);
});

test('coupon uses count from real orders, cancelled excluded', () => {
  const orders = [
    order({ id: 'a', notes: posNotes({ payment: 'cash', shiftId: 's', kind: 'sale', ofOrder: '', cashier: 'x', couponId: 'cpn_1', couponDiscount: 5 }) }),
    order({ id: 'b', status: 'cancelled', notes: posNotes({ payment: 'cash', shiftId: 's', kind: 'sale', ofOrder: '', cashier: 'x', couponId: 'cpn_1', couponDiscount: 5 }) }),
    order({ id: 'c', notes: `ملاحظة${loyaltyNoteSuffix({ couponId: 'cpn_1', couponDiscount: 5 })}` }),
  ];
  assert.equal(couponUses(orders, 'cpn_1'), 2);
});

/* ---------------- loyalty ---------------- */

test('loyalty balance: earn on completed only, redeem from sale, by phone', () => {
  const settings = { ...DEFAULT_POS_SETTINGS, loyaltyEnabled: true, loyaltyEarnPerSar: 1 };
  assert.equal(pointsForAmount(57.9, settings), 57);
  assert.equal(pointsForAmount(100, DEFAULT_POS_SETTINGS), 0);
  const orders = [
    order({ id: 'a', notes: posNotes({ payment: 'cash', shiftId: 's', kind: 'sale', ofOrder: '', cashier: 'x', pointsEarned: 100 }) }),
    order({ id: 'b', status: 'ready_for_pickup', customerPhone: '+966555123456',
      notes: posNotes({ payment: 'credit', shiftId: 's', kind: 'sale', ofOrder: '', cashier: 'x', pointsEarned: 50 }) }),
    order({ id: 'c', notes: posNotes({ payment: 'cash', shiftId: 's', kind: 'sale', ofOrder: '', cashier: 'x', pointsRedeemed: 30, pointsEarned: 10 }) }),
    order({ id: 'd', status: 'cancelled', notes: posNotes({ payment: 'cash', shiftId: 's', kind: 'sale', ofOrder: '', cashier: 'x', pointsRedeemed: 999 }) }),
    order({ id: 'e', customerPhone: '0555999888', notes: posNotes({ payment: 'cash', shiftId: 's', kind: 'sale', ofOrder: '', cashier: 'x', pointsEarned: 500 }) }),
  ];
  const balance = loyaltyBalance(orders, '0555123456');
  assert.equal(balance.earned, 110);
  assert.equal(balance.redeemed, 30);
  assert.equal(balance.balance, 80);
  assert.equal(balance.pendingEarn, 50);
  assert.equal(phoneKey('+966 55 512 3456'), '555123456');
});

test('redeem evaluation caps at balance/net and enforces the minimum', () => {
  const settings = {
    ...DEFAULT_POS_SETTINGS, loyaltyEnabled: true,
    loyaltyRedeemSarPerPoint: 0.05, loyaltyMinRedeemPoints: 100,
  };
  const all = evaluateRedeem({ balance: 400, requestedPoints: 0, netSubtotal: 100, settings });
  assert.equal(all.ok, true);
  assert.equal(all.points, 400);
  assert.equal(all.discount, 20);
  const capped = evaluateRedeem({ balance: 400, requestedPoints: 0, netSubtotal: 10, settings });
  assert.equal(capped.points, 200);
  assert.equal(capped.discount, 10);
  assert.equal(evaluateRedeem({ balance: 50, requestedPoints: 0, netSubtotal: 100, settings }).ok, false);
  assert.equal(evaluateRedeem({ balance: 400, requestedPoints: 0, netSubtotal: 100, settings: DEFAULT_POS_SETTINGS }).ok, false);
});

test('loyalty marker parses POS extras and website note suffix', () => {
  const pos = parseLoyaltyMarker(posNotes({
    payment: 'mixed', shiftId: 's', kind: 'sale', ofOrder: '', cashier: 'x',
    cashAmount: 10, cardAmount: 10, pointsEarned: 20, pointsRedeemed: 100,
    couponId: 'cpn_1', couponDiscount: 5, priceEdited: true,
  }));
  assert.deepEqual(pos, {
    pointsEarned: 20, pointsRedeemed: 100, couponId: 'cpn_1',
    couponDiscount: 5, priceEdited: true,
  });
  const web = parseLoyaltyMarker(`بدون بصل${loyaltyNoteSuffix({ pointsEarned: 15, couponId: 'cpn_2', couponDiscount: 3 })}`);
  assert.equal(web?.pointsEarned, 15);
  assert.equal(web?.couponId, 'cpn_2');
  assert.equal(parseLoyaltyMarker('ملاحظة عادية'), null);
  // Marker stays parseable and inside the 500-char rules cap.
  const notes = posNotes({
    payment: 'cash', shiftId: 's'.repeat(200), kind: 'sale', ofOrder: '',
    cashier: 'ك'.repeat(200), pointsEarned: 5,
  }, 'x'.repeat(600));
  assert.ok(notes.length <= 500);
  assert.equal(parsePosMarker(notes)?.pointsEarned, 5);
});

/* ---------------- credit accounts ---------------- */

test('credit accounts group unpaid invoices per customer with overdue', () => {
  const credit = (id: string, phone: string, total: number, due: string) => order({
    id, customerPhone: phone, grandTotal: total, status: 'ready_for_pickup',
    notes: posNotes({ payment: 'credit', shiftId: 's', kind: 'sale', ofOrder: '', cashier: 'x', dueDate: due }),
  });
  const accounts = creditAccounts([
    credit('a', '0555123456', 100, '2026-12-20'),
    credit('b', '+966555123456', 50, '2027-01-10'),
    credit('c', '0555999888', 70, ''),
    order({ id: 'd', status: 'completed', notes: posNotes({ payment: 'credit', shiftId: 's', kind: 'sale', ofOrder: '', cashier: 'x' }) }),
  ], 'org_1', '2026-12-29');
  assert.equal(accounts.length, 2);
  assert.equal(accounts[0].pendingTotal, 150);
  assert.equal(accounts[0].pending.length, 2);
  assert.equal(accounts[0].overdueCount, 1);
  assert.equal(accounts[0].oldestDueDate, '2026-12-20');
});

/* ---------------- PIN + discount limit ---------------- */

test('manager PIN format, hash and verify (wrong PIN rejected)', async () => {
  assert.match(pinFormatError('12345'), /6/);
  assert.match(pinFormatError('111111'), /تخمين/);
  assert.match(pinFormatError('123456'), /تخمين/);
  assert.equal(pinFormatError('482916'), '');
  const hash = await hashManagerPin('482916', 5000);
  assert.ok(hash.startsWith('pbkdf2$5000$'));
  assert.equal(await verifyManagerPin('482916', hash), true);
  assert.equal(await verifyManagerPin('482917', hash), false);
  assert.equal(await verifyManagerPin('482916', 'garbage'), false);
});

test('discount limit: employee above limit needs PIN, manager never', () => {
  const base = { manualDiscount: 15, netBeforeDiscount: 100, limitPercent: 10 };
  assert.equal(discountNeedsPin({ role: 'employee', ...base }), true);
  assert.equal(discountNeedsPin({ role: 'employee', ...base, manualDiscount: 10 }), false);
  assert.equal(discountNeedsPin({ role: 'organization_manager', ...base }), false);
  assert.equal(discountNeedsPin({ role: 'employee', ...base, manualDiscount: 0 }), false);
});

/* ---------------- cashier-only ---------------- */

test('cashier-only role: preset, sections and home visibility', () => {
  assert.deepEqual(CASHIER_ONLY_PERMISSIONS, ['pos.cashier', 'orders.view', 'orders.update_status']);
  assert.deepEqual(CASHIER_ONLY_SECTIONS, ['pos', 'orders', 'help_center']);
  assert.equal(isCashierOnly('employee', CASHIER_ONLY_PERMISSIONS), true);
  assert.equal(isCashierOnly('organization_manager', CASHIER_ONLY_PERMISSIONS), false);
  const home = employeeHomeVisibility('employee', CASHIER_ONLY_PERMISSIONS);
  assert.equal(home.productsCard, false);
  assert.equal(home.salesTotal, false);
  assert.equal(home.reportsCard, false);
  assert.equal(home.recentOrders, true);
});

/* ---------------- reports ---------------- */

test('phase-3 report: profit, tax, least selling, per cashier', () => {
  const milk = product('p1', 10, withCostTaxMarkers(withStockMarkers('', 50, 5), 6, null));
  const bread = product('p2', 5); // no cost recorded
  const rice = product('p3', 20, withCostTaxMarkers('', 12, null)); // never sold
  const sale = order({
    id: 'a', grandTotal: 23, subtotal: 23, discountTotal: 2,
    items: [
      { productId: 'p1', productName: 'حليب', quantity: 2, unitBasePrice: 10.75, optionsTotal: 0, addonsTotal: 0, discountPerUnit: 0, lineTotal: 21.5, selectedOptions: [], selectedAddons: [] },
      { productId: 'p2', productName: 'خبز', quantity: 1, unitBasePrice: 1.5, optionsTotal: 0, addonsTotal: 0, discountPerUnit: 0, lineTotal: 1.5, selectedOptions: [], selectedAddons: [] },
    ],
    notes: posNotes({ payment: 'cash', shiftId: 's', kind: 'sale', ofOrder: '', cashier: 'أحمد', taxPercent: 15, taxAmount: 3 }),
  });
  const ret = order({
    id: 'b', grandTotal: 10.75, subtotal: 10.75,
    items: [{ productId: 'p1', productName: 'حليب', quantity: 1, unitBasePrice: 10.75, optionsTotal: 0, addonsTotal: 0, discountPerUnit: 0, lineTotal: 10.75, selectedOptions: [], selectedAddons: [] }],
    notes: posNotes({ payment: 'cash', shiftId: 's', kind: 'return', ofOrder: 'a', cashier: 'أحمد', taxAmount: 1.5 }),
  });
  const report = computePosPhase3Report([sale, ret], [milk, bread, rice], 'org_1');
  assert.equal(report.salesTotal, 12.25);
  assert.equal(report.taxTotal, 1.5);
  assert.equal(report.costTotal, 6); // (2-1) * 6
  assert.equal(report.costCoveredRevenue, 10.75);
  assert.equal(report.costMissingRevenue, 1.5);
  assert.equal(report.netProfit, 3.25); // 10.75 - 1.5 tax - 6 cost
  assert.ok(report.costCoveragePercent > 87 && report.costCoveragePercent < 88);
  assert.equal(report.leastSelling[0].productId, 'p3');
  assert.equal(report.leastSelling[0].qty, 0);
  assert.equal(report.perCashier.length, 1);
  assert.equal(report.perCashier[0].cashier, 'أحمد');
  assert.equal(report.perCashier[0].invoices, 1);
  assert.equal(report.perCashier[0].sales, 23);
  assert.equal(report.perCashier[0].cash, 23);
  assert.equal(report.perCashier[0].returns, 10.75);
  assert.equal(report.perCashier[0].discounts, 2);
});

/* ---------------- price override in the pricing engine ---------------- */

test('manual unit price override folds into lines exactly (up and down)', () => {
  const items = [product('p1', 10)];
  const down = verifyAndBuildOrderPricing({
    orgId: 'org_1', branch, fulfillmentType: 'pickup',
    cartItems: [{ productId: 'p1', quantity: 2, selectedOptionChoices: {}, selectedAddonIds: {}, unitPriceOverride: 7 }],
    products: items, optionGroups: [], addonGroups: [], overrides: [], offers: [],
    taxPercent: 0,
  });
  assert.equal(down.grandTotal, 14);
  assert.equal(down.items[0].lineTotal, 14);
  assert.equal(
    down.items[0].quantity * (down.items[0].unitBasePrice + down.items[0].optionsTotal +
      down.items[0].addonsTotal - down.items[0].discountPerUnit),
    14
  );
  const up = verifyAndBuildOrderPricing({
    orgId: 'org_1', branch, fulfillmentType: 'pickup',
    cartItems: [{ productId: 'p1', quantity: 1, selectedOptionChoices: {}, selectedAddonIds: {}, unitPriceOverride: 15 }],
    products: items, optionGroups: [], addonGroups: [], overrides: [], offers: [],
    taxPercent: 15,
  });
  // 15 + 15% tax folded in = 17.25, line equation exact.
  assert.equal(up.grandTotal, 17.25);
  assert.equal(up.taxTotal, 2.25);
  assert.equal(
    Math.round(up.items[0].quantity * (up.items[0].unitBasePrice + up.items[0].optionsTotal +
      up.items[0].addonsTotal - up.items[0].discountPerUnit) * 100) / 100,
    17.25
  );
});

/* ---------------- receipt editor lines ---------------- */

test('receipt lines carry VAT/CR, policy, welcome; tax toggle hides tax', () => {
  const settings = {
    ...DEFAULT_POS_SETTINGS,
    vatNumber: '300000000000003', crNumber: '1010000000',
    welcomeMessage: 'أهلاً بكم دائماً', returnPolicy: 'الاسترجاع خلال 7 أيام',
  };
  const sale = order({
    grandTotal: 23, subtotal: 23,
    notes: posNotes({
      payment: 'cash', shiftId: 's', kind: 'sale', ofOrder: '', cashier: 'أحمد',
      taxPercent: 15, taxAmount: 3, couponDiscount: 2, pointsEarned: 23,
    }),
  });
  const lines = orderReceiptLines(sale, money, { settings });
  assert.ok(lines.some((l) => l.includes('الرقم الضريبي: 300000000000003')));
  assert.ok(lines.some((l) => l.includes('السجل التجاري: 1010000000')));
  assert.ok(lines.some((l) => l.includes('سياسة الاسترجاع')));
  assert.ok(lines.some((l) => l.includes('أهلاً بكم دائماً')));
  assert.ok(lines.some((l) => l.includes('خصم كوبون')));
  assert.ok(lines.some((l) => l.includes('نقاط مكتسبة')));
  const noTax = orderReceiptLines(sale, money, { settings: { ...settings, showTax: false } });
  assert.ok(!noTax.some((l) => l.startsWith('الضريبة')));
  // Legacy callers unchanged: no VAT line without settings.
  assert.ok(!orderReceiptLines(sale, money).some((l) => l.includes('الرقم الضريبي')));
});

/* ---------------- serializers + prepared rules ---------------- */

test('customer and shift serializers emit exactly the rules key sets', () => {
  const customer = customerToFirestore({
    id: 'cust_1', orgId: 'org_1', uid: 'cust_1', name: 'سارة',
    phone: '0555123456', lastAddress: '', ordersCount: 0, totalSpent: 0,
    lastOrderAt: '2026-12-29T10:00:00.000Z',
  });
  assert.deepEqual(Object.keys(customer).sort(), [
    'id', 'lastAddress', 'lastOrderAt', 'name', 'ordersCount', 'orgId',
    'phone', 'totalSpent', 'uid', 'updatedAt',
  ]);
  const shift = shiftRecordToFirestore({
    id: 'shift_1', orgId: 'org_1', branchId: 'br_1', cashier: 'أحمد',
    openedAt: 'a', closedAt: 'b', openingCash: 100, sales: 500,
    cashSales: 300, cardSales: 200, returns: 0, expenses: 20,
    expectedCash: 380, expectedCard: 200, countedCash: 375,
    countedCard: 200, cashVariance: -5, cardVariance: 0,
    invoiceCount: 9, expensesJson: '[]',
  });
  assert.equal(Object.keys(shift).length, 20);
  assert.equal(shift.cashVariance, -5);
});

test('prepared rules: pos.cashier, posPrivate and shifts present, unpublished note', () => {
  const rules = readFileSync('firestore.rules', 'utf8');
  assert.ok(rules.includes("'pos.cashier'"));
  assert.ok(rules.includes('match /posPrivate/{docId}'));
  assert.ok(rules.includes('match /shifts/{shiftId}'));
  assert.ok(rules.includes("employeeHasPermission(orgId, 'pos.cashier')"));
  // The PIN hash must never ride the public palette in code.
  const phase3 = readFileSync('src/services/posPhase3.ts', 'utf8');
  assert.ok(!phase3.includes('managerPinHash:'));
});

test('manual live-test fixes: Z close first, invoice search replaceable, order type reset', () => {
  const pos = readFileSync('src/pages/org/sections/PosSection.tsx', 'utf8');
  // Z closing: local close happens before printing/cloud, both
  // best-effort, and every outcome toasts in Arabic.
  const closeAt = pos.indexOf('saveShiftLocal(null);');
  const printAt = pos.indexOf('printed = printReceipt(');
  assert.ok(closeAt > -1 && printAt > closeAt);
  assert.ok(pos.includes('أُغلقت الوردية بتقفيل Z، لكن تعذّرت الطباعة'));
  assert.ok(pos.includes('لا توجد وردية مفتوحة لإغلاقها'));
  // Invoice search query is uncontrolled so text replacement always
  // works, with a clear button.
  assert.ok(pos.includes('ref={queryInputRef}'));
  assert.ok(pos.includes('defaultValue=""'));
  assert.ok(!pos.includes('value={filters.query}'));
  // Order type resets after a sale (and after holding an invoice).
  assert.ok((pos.match(/setOrderType\(orderTypeOptions\[0\]\.id\)/g) ?? []).length >= 2);
});
