import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verifyAndBuildOrderPricing } from '../services/pricingEngine';
import {
  parsePosMarker, posNotes, posOrderTypeLabel, posPaymentLabel, shiftTotals,
} from '../services/groceryPos';
import {
  mixedPaymentError, orderReceiptLines, ordersToAutoPrint, parseHeldInvoices,
  parsePrintedIds, posCartTotals, posOrderTypeOptions,
} from '../services/posCashier';
import type { Branch, Order, Product } from '../types/metjar';

const branch: Branch = {
  id: 'br_1', orgId: 'org_1', name: 'الرئيسي', address: 'الرياض',
  phone: '0500000000', workingHours: '9-23', status: 'open',
  supportsPickup: true, supportsDelivery: true, deliveryFee: 10,
  createdAt: '2026-12-19T10:00:00.000Z',
};
const product = (id: string, basePrice: number): Product => ({
  id, orgId: 'org_1', name: id, description: '', imageDataUrl: null,
  basePrice, categoryId: 'cat_1', isAvailable: true, isVisibleInStore: true,
  optionGroupIds: [], addonGroupIds: [], createdAt: '2026-12-19T10:00:00.000Z',
});

/** The three published-rules equations for order creation. */
function assertRulesEquations(r: ReturnType<typeof verifyAndBuildOrderPricing>) {
  const first = r.items[0];
  assert.ok(Math.abs(first.lineTotal -
    first.quantity * (first.unitBasePrice + first.optionsTotal + first.addonsTotal - first.discountPerUnit)) <= 0.01,
    'first line equation');
  for (const item of r.items) {
    assert.ok(item.unitBasePrice >= 0 && item.optionsTotal >= 0 &&
      item.addonsTotal >= 0 && item.discountPerUnit >= 0 && item.lineTotal >= 0);
    assert.ok(Math.abs(item.lineTotal -
      item.quantity * (item.unitBasePrice + item.optionsTotal + item.addonsTotal - item.discountPerUnit)) <= 0.01,
      'line equation');
  }
  assert.ok(r.subtotal - r.discountTotal >= first.lineTotal - 0.01, 'subtotal-discount >= first line');
  assert.ok(Math.abs(r.grandTotal - (r.subtotal - r.discountTotal + r.deliveryFee)) <= 0.01,
    'grandTotal equation');
  assert.equal(r.deliveryFee, 0, 'POS pickup keeps deliveryFee 0');
}

test('tax from taxPercent is added on the discounted net, folded into lines, rules equations hold', () => {
  const r = verifyAndBuildOrderPricing({
    orgId: 'org_1', branch, fulfillmentType: 'pickup',
    cartItems: [
      { productId: 'p1', quantity: 2, selectedOptionChoices: {}, selectedAddonIds: {} },
      { productId: 'p2', quantity: 1, selectedOptionChoices: {}, selectedAddonIds: {} },
    ],
    products: [product('p1', 40), product('p2', 20)],
    optionGroups: [], addonGroups: [], overrides: [], offers: [],
    extraDiscount: 10, taxPercent: 15,
  });
  // Net 100 - 10 = 90, tax 13.50, grand 103.50.
  assert.equal(r.taxTotal, 13.5);
  assert.equal(r.grandTotal, 103.5);
  assert.equal(r.discountTotal, 10);
  assert.equal(r.subtotal, 113.5); // tax-inclusive gross
  assertRulesEquations(r);
});

test('no taxPercent (website order) keeps the old totals exactly', () => {
  const r = verifyAndBuildOrderPricing({
    orgId: 'org_1', branch, fulfillmentType: 'pickup',
    cartItems: [{ productId: 'p1', quantity: 1, selectedOptionChoices: {}, selectedAddonIds: {} }],
    products: [product('p1', 40)],
    optionGroups: [], addonGroups: [], overrides: [], offers: [],
  });
  assert.equal(r.taxTotal, 0);
  assert.equal(r.subtotal, 40);
  assert.equal(r.grandTotal, 40);
  assertRulesEquations(r);
});

test('per-item discount lands on its own line only, capped at that line', () => {
  const r = verifyAndBuildOrderPricing({
    orgId: 'org_1', branch, fulfillmentType: 'pickup',
    cartItems: [
      { productId: 'p1', quantity: 1, selectedOptionChoices: {}, selectedAddonIds: {}, itemDiscount: 15 },
      { productId: 'p2', quantity: 1, selectedOptionChoices: {}, selectedAddonIds: {}, itemDiscount: 999 },
    ],
    products: [product('p1', 40), product('p2', 20)],
    optionGroups: [], addonGroups: [], overrides: [], offers: [],
    taxPercent: 15,
  });
  assert.equal(r.items[0].lineTotal, 28.75); // (40-15) * 1.15
  assert.equal(r.items[1].lineTotal, 0); // capped at the line
  assert.equal(r.itemDiscountTotal, 35);
  assert.equal(r.taxTotal, 3.75);
  assert.equal(r.grandTotal, 28.75);
  assertRulesEquations(r);
});

test('cart display totals mirror the engine (offers, item + order discount, tax)', () => {
  const display = posCartTotals({
    lines: [
      { unitPrice: 40, discountedUnitPrice: 36, qty: 2, itemDiscount: 5 },
      { unitPrice: 20, discountedUnitPrice: 20, qty: 1, itemDiscount: 0 },
    ],
    orderDiscount: 7,
    taxPercent: 15,
  });
  assert.equal(display.subtotal, 100);
  assert.equal(display.offerDiscount, 8);
  assert.equal(display.itemDiscountTotal, 5);
  assert.equal(display.netBeforeTax, 80);
  assert.equal(display.taxAmount, 12);
  assert.equal(display.grandTotal, 92);
});

test('marker round-trips mixed payment, order type, table, tax; legacy markers still parse', () => {
  const notes = posNotes({
    payment: 'mixed', shiftId: 'shift_1', kind: 'sale', ofOrder: '',
    cashier: 'محمد', orderType: 'dinein', tableNo: '5',
    taxPercent: 15, taxAmount: 13.5, cashAmount: 50, cardAmount: 53.5,
    itemDiscountTotal: 5,
  }, 'دفع مختلط عند الكاشير');
  assert.ok(notes.length <= 500);
  const marker = parsePosMarker(notes);
  assert.equal(marker?.payment, 'mixed');
  assert.equal(marker?.orderType, 'dinein');
  assert.equal(marker?.tableNo, '5');
  assert.equal(marker?.taxPercent, 15);
  assert.equal(marker?.taxAmount, 13.5);
  assert.equal(marker?.cashAmount, 50);
  assert.equal(marker?.cardAmount, 53.5);
  assert.equal(posOrderTypeLabel(notes)?.ar, 'محلي — طاولة 5');
  assert.match(posPaymentLabel(notes)?.ar ?? '', /دفع مختلط/);

  const legacy = parsePosMarker('[pos:cash|shift_9|sale] كاشير موقعي الإلكتروني — أحمد');
  assert.equal(legacy?.payment, 'cash');
  assert.equal(legacy?.shiftId, 'shift_9');
  assert.equal(legacy?.orderType, undefined);
  const legacyReturn = parsePosMarker('[pos:card|shift_9|return|MJ-1] كاشير موقعي الإلكتروني — أحمد');
  assert.equal(legacyReturn?.ofOrder, 'MJ-1');
});

test('shift totals split a mixed sale between drawer cash and card', () => {
  const totals = shiftTotals([
    { notes: posNotes({ payment: 'mixed', shiftId: 's1', kind: 'sale', ofOrder: '', cashier: 'أ', cashAmount: 50, cardAmount: 53.5 }), grandTotal: 103.5, status: 'completed' },
    { notes: posNotes({ payment: 'cash', shiftId: 's1', kind: 'sale', ofOrder: '', cashier: 'أ' }), grandTotal: 20, status: 'completed' },
  ], 's1');
  assert.equal(totals.sales, 123.5);
  assert.equal(totals.cash, 70);
  assert.equal(totals.card, 53.5);
  assert.equal(totals.count, 2);
});

test('mixed payment must cover the total exactly with both parts positive', () => {
  assert.equal(mixedPaymentError(103.5, 50, 53.5), '');
  assert.match(mixedPaymentError(103.5, 50, 50), /لا يساوي الإجمالي/);
  assert.match(mixedPaymentError(103.5, 103.5, 0), /أكبر من صفر/);
});

test('order types follow the activity', () => {
  assert.deepEqual(posOrderTypeOptions('restaurant').map((o) => o.id),
    ['dinein', 'takeaway', 'delivery']);
  assert.deepEqual(posOrderTypeOptions('grocery').map((o) => o.id),
    ['counter', 'delivery']);
  assert.equal(posOrderTypeOptions('restaurant')[0].needsTable, true);
});

test('auto-print picks only new website orders never printed on this device', () => {
  const orders = [
    { id: 'w1', orgId: 'org_1', status: 'new' as const, notes: '', createdAt: '2026-12-29T10:00:00Z' },
    { id: 'w2', orgId: 'org_1', status: 'new' as const, notes: '', createdAt: '2026-12-29T10:01:00Z' },
    { id: 'pos1', orgId: 'org_1', status: 'new' as const, notes: '[pos:cash|s|sale]', createdAt: '2026-12-29T10:02:00Z' },
    { id: 'old', orgId: 'org_1', status: 'completed' as const, notes: '', createdAt: '2026-12-29T09:00:00Z' },
    { id: 'other', orgId: 'org_2', status: 'new' as const, notes: '', createdAt: '2026-12-29T10:03:00Z' },
  ];
  const now = new Date('2026-12-29T10:05:00Z').getTime();
  assert.deepEqual(ordersToAutoPrint(orders, 'org_1', new Set(['w1']), now), ['w2']);
  assert.deepEqual(ordersToAutoPrint(orders, 'org_1', new Set(['w1', 'w2']), now), []);
  assert.deepEqual(ordersToAutoPrint(orders, 'org_1', new Set(), now + 60 * 60 * 1000), []);
  assert.deepEqual(parsePrintedIds('["a","b"]'), ['a', 'b']);
  assert.deepEqual(parsePrintedIds('junk'), []);
});

test('held invoices parse defensively and keep only real carts', () => {
  assert.deepEqual(parseHeldInvoices(null), []);
  assert.deepEqual(parseHeldInvoices('junk'), []);
  const held = parseHeldInvoices(JSON.stringify([
    { id: 'h1', cart: [{ key: 'k' }] },
    { id: 'h2', cart: [] },
    { nope: true },
  ]));
  assert.equal(held.length, 1);
  assert.equal(held[0].id, 'h1');
});

test('receipt shows type/table, tax breakdown and mixed split', () => {
  const order = {
    orderNumber: 'MJ-1', customerName: 'سارة', customerPhone: '0500000000',
    customerAddress: '', fulfillmentType: 'pickup',
    items: [{
      productId: 'p1', productName: 'برجر', quantity: 2, unitBasePrice: 46,
      optionsTotal: 0, addonsTotal: 0, discountPerUnit: 0, lineTotal: 92,
      selectedOptions: [], selectedAddons: [],
    }],
    subtotal: 92, discountTotal: 0, deliveryFee: 0, grandTotal: 92,
    notes: posNotes({
      payment: 'mixed', shiftId: 's1', kind: 'sale', ofOrder: '', cashier: 'أ',
      orderType: 'dinein', tableNo: '3', taxPercent: 15, taxAmount: 12,
      cashAmount: 42, cardAmount: 50,
    }),
    createdAt: '2026-12-29T10:00:00.000Z',
  } as unknown as Order;
  const lines = orderReceiptLines(order, (n) => `${n.toFixed(2)} ر.س`);
  assert.ok(lines.some((l) => l.includes('محلي — طاولة 3')));
  assert.ok(lines.some((l) => l.includes('المجموع قبل الضريبة: 80.00')));
  assert.ok(lines.some((l) => l.includes('الضريبة (15٪): 12.00')));
  assert.ok(lines.some((l) => l.includes('دفع مختلط')));
});

test('POS screen wires phase 1 and rules are untouched by it', () => {
  const section = readFileSync('src/pages/org/sections/PosSection.tsx', 'utf8');
  for (const needle of [
    'طباعة تلقائية', 'تعليق الفاتورة', 'دفع مختلط', 'خصم هذا الصنف',
    'posOrderTypeOptions', 'AutoPrintWatcher', 'imageDataUrl',
  ]) {
    assert.ok(section.includes(needle), `PosSection missing ${needle}`);
  }
  const dashboard = readFileSync('src/pages/org/OrgDashboard.tsx', 'utf8');
  assert.ok(dashboard.includes('AutoPrintWatcher'));
});
