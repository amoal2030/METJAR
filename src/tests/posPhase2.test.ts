import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { verifyAndBuildOrderPricing } from '../services/pricingEngine';
import {
  creditSettlementNote, isCreditPending, parseCreditSettlement, parsePosMarker,
  posNotes, posPaymentLabel, productCost, productTaxPercent, shiftTotals,
  stripGroceryMarkers, withCostTaxMarkers, withStockMarkers,
} from '../services/groceryPos';
import { posCartTotals } from '../services/posCashier';
import {
  buildReturnDraft, cashierNames, creditSummary, exchangeDifferenceLabelAr,
  invoiceText, invoiceWhatsAppUrl, purchaseError, purchaseStockDeltas,
  purchaseTotal, returnableQty, searchInvoices, supplierError, whatsappDigits,
  EMPTY_INVOICE_FILTERS,
} from '../services/posPhase2';
import {
  purchaseFromFirestore, purchaseToFirestore, supplierFromFirestore, supplierToFirestore,
} from '../services/firestoreDataService';
import { computeReportStats, orderPaymentKind, orderSignedRevenue } from '../utils/reportLogic';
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
const posSale = (patch: Partial<Order> = {}): Order => order({
  notes: posNotes({ payment: 'cash', shiftId: 'shift_1', kind: 'sale', ofOrder: '', cashier: 'عبدالله' }),
  ...patch,
});
const money = (n: number) => `${n.toFixed(2)} ر.س`;

test('invoice search by number, date range and cashier', () => {
  const a = posSale({ id: 'o1', orderNumber: 'MJ-AAAA1111', createdAt: '2026-12-28T10:00:00.000Z' });
  const b = order({
    id: 'o2', orderNumber: 'MJ-BBBB2222', createdAt: '2026-12-29T10:00:00.000Z',
    notes: posNotes({ payment: 'card', shiftId: 'shift_2', kind: 'sale', ofOrder: '', cashier: 'محمد' }),
  });
  const c = order({ id: 'o3', orderNumber: 'MJ-CCCC3333', notes: 'طلب موقع', createdAt: '2026-12-29T11:00:00.000Z' });
  const all = [a, b, c];
  assert.deepEqual(searchInvoices(all, 'org_1', { ...EMPTY_INVOICE_FILTERS, query: 'BBBB' }).map((o) => o.id), ['o2']);
  assert.deepEqual(searchInvoices(all, 'org_1', { ...EMPTY_INVOICE_FILTERS, cashier: 'عبدالله' }).map((o) => o.id), ['o1']);
  assert.deepEqual(
    searchInvoices(all, 'org_1', { ...EMPTY_INVOICE_FILTERS, dateFrom: '2026-12-29', dateTo: '2026-12-29' }).map((o) => o.id),
    ['o3', 'o2']
  );
  assert.deepEqual(searchInvoices(all, 'org_1', { ...EMPTY_INVOICE_FILTERS, kind: 'website' }).map((o) => o.id), ['o3']);
  assert.deepEqual(searchInvoices(all, 'org_1', { ...EMPTY_INVOICE_FILTERS, query: '0555123456' }).length, 3);
  assert.deepEqual(cashierNames(all), ['عبدالله', 'محمد']);
});

test('WhatsApp invoice link: Saudi number normalized, text carries the invoice', () => {
  assert.equal(whatsappDigits('0555123456'), '966555123456');
  assert.equal(whatsappDigits('+966 55 512 3456'), '966555123456');
  assert.equal(whatsappDigits('0500000000'), '966500000000');
  assert.equal(whatsappDigits('123'), '');
  const url = invoiceWhatsAppUrl(posSale(), 'متجر النور', money);
  assert.ok(url.startsWith('https://wa.me/966555123456?text='));
  const text = decodeURIComponent(url.split('text=')[1]);
  assert.ok(text.includes('MJ-AAAA1111'));
  assert.ok(text.includes('حليب × 2'));
  assert.ok(text.includes('الإجمالي: 20.00 ر.س'));
  // Unusable phone: share picker, never a wrong number.
  assert.ok(invoiceWhatsAppUrl(posSale({ customerPhone: '0500' }), 'متجر', money).startsWith('https://wa.me/?text='));
  assert.ok(invoiceText(posSale(), 'متجر النور', money).includes('نقدي مدفوع عند الكاشير'));
});

test('single-item return priced from what was paid, capped by already-returned', () => {
  const original = posSale({
    items: [{
      productId: 'p1', productName: 'حليب', quantity: 4, unitBasePrice: 11.5,
      optionsTotal: 0, addonsTotal: 0, discountPerUnit: 1.5, lineTotal: 40,
      selectedOptions: [], selectedAddons: [],
    }],
    subtotal: 46, discountTotal: 6, grandTotal: 40,
  });
  const draft = buildReturnDraft([{ item: original.items[0], qty: 1 }]);
  assert.equal(draft.grandTotal, 10); // 40 paid / 4, not today's price
  const first = draft.items[0];
  assert.ok(Math.abs(first.lineTotal - first.quantity *
    (first.unitBasePrice + first.optionsTotal + first.addonsTotal - first.discountPerUnit)) <= 0.01);
  assert.equal(draft.subtotal - draft.discountTotal >= first.lineTotal - 0.01, true);

  const priorReturn = order({
    id: 'ret_1', status: 'completed',
    notes: posNotes({ payment: 'cash', shiftId: 'shift_1', kind: 'return', ofOrder: original.id, cashier: 'عبدالله' }),
    items: [{ ...original.items[0], quantity: 3, lineTotal: 30 }],
  });
  assert.equal(returnableQty(original, [original, priorReturn], original.items[0]), 1);
  const cancelledReturn = { ...priorReturn, id: 'ret_2', status: 'cancelled' as const };
  assert.equal(returnableQty(original, [original, cancelledReturn], original.items[0]), 4);
  assert.throws(() => buildReturnDraft([{ item: original.items[0], qty: 0 }]));
  assert.equal(exchangeDifferenceLabelAr(40, 55), 'الفرق على العميل: 15.00 ر.س');
  assert.equal(exchangeDifferenceLabelAr(40, 30), 'يُرجع للعميل: 10.00 ر.س');
  assert.equal(exchangeDifferenceLabelAr(40, 40), 'لا فرق — الاستبدال متساوٍ');
});

test('credit invoice: marker, pending list, settlement, shift drawer truth', () => {
  const notes = posNotes({
    payment: 'credit', shiftId: 'shift_1', kind: 'sale', ofOrder: '',
    cashier: 'عبدالله', dueDate: '2027-01-05',
  }, 'بيع آجل — يُسدد لاحقاً');
  const marker = parsePosMarker(notes);
  assert.equal(marker?.payment, 'credit');
  assert.equal(marker?.dueDate, '2027-01-05');
  assert.ok(posPaymentLabel(notes)?.ar.includes('آجل'));
  assert.ok(notes.length <= 500);

  const pending = order({ id: 'cr1', notes, status: 'ready_for_pickup', grandTotal: 80 });
  assert.equal(isCreditPending(pending), true);
  const summary = creditSummary([pending], 'org_1', '2027-01-06');
  assert.equal(summary.pendingTotal, 80);
  assert.equal(summary.overdue.length, 1);

  // Sold in shift_1, settled cash in shift_2: counts in shift_2 only.
  const settled = order({
    id: 'cr1', notes, status: 'completed', grandTotal: 80,
    timeline: [
      { status: 'new', timestamp: '2026-12-29T10:00:00.000Z', actorName: 'عبدالله', actorRole: 'employee', note: '' },
      { status: 'completed', timestamp: '2027-01-03T10:00:00.000Z', actorName: 'عبدالله', actorRole: 'employee', note: creditSettlementNote('cash', 'shift_2') },
    ],
  });
  assert.deepEqual(parseCreditSettlement(settled.timeline), { payment: 'cash', shiftId: 'shift_2' });
  assert.equal(shiftTotals([pending], 'shift_1').creditPending, 80);
  assert.equal(shiftTotals([pending], 'shift_1').cash, 0);
  assert.equal(shiftTotals([settled], 'shift_2').cash, 80);
  assert.equal(shiftTotals([settled], 'shift_1').cash, 0);
  assert.equal(isCreditPending(settled), false);
});

test('cost + per-product tax markers save, strip from display, tax applies at POS', () => {
  const desc = withCostTaxMarkers(withStockMarkers('حليب طازج', 10, 5), 6.5, 0);
  assert.equal(productCost(desc), 6.5);
  assert.equal(productTaxPercent(desc), 0);
  assert.equal(stripGroceryMarkers(desc), 'حليب طازج');
  assert.equal(productCost(withCostTaxMarkers(desc, null, undefined)), null);
  assert.equal(productTaxPercent(withCostTaxMarkers(desc, undefined, null)), null);

  // Org tax 15%: exempt product (0%) + normal product.
  const r = verifyAndBuildOrderPricing({
    orgId: 'org_1', branch, fulfillmentType: 'pickup',
    cartItems: [
      { productId: 'p1', quantity: 1, selectedOptionChoices: {}, selectedAddonIds: {} },
      { productId: 'p2', quantity: 1, selectedOptionChoices: {}, selectedAddonIds: {} },
    ],
    products: [product('p1', 100, '[ptax:0]'), product('p2', 100)],
    optionGroups: [], addonGroups: [], overrides: [], offers: [],
    taxPercent: 15,
  });
  assert.equal(r.taxTotal, 15);
  assert.equal(r.grandTotal, 215);
  // Display totals mirror the engine exactly.
  const display = posCartTotals({
    lines: [
      { unitPrice: 100, discountedUnitPrice: 100, qty: 1, itemDiscount: 0, taxPercent: 0 },
      { unitPrice: 100, discountedUnitPrice: 100, qty: 1, itemDiscount: 0 },
    ],
    orderDiscount: 0, taxPercent: 15,
  });
  assert.equal(display.taxAmount, 15);
  assert.equal(display.grandTotal, 215);
  // Website order (no taxPercent): product marker never taxes it.
  const web = verifyAndBuildOrderPricing({
    orgId: 'org_1', branch, fulfillmentType: 'pickup',
    cartItems: [{ productId: 'p1', quantity: 1, selectedOptionChoices: {}, selectedAddonIds: {} }],
    products: [product('p1', 100, '[ptax:15]')],
    optionGroups: [], addonGroups: [], overrides: [], offers: [],
  });
  assert.equal(web.taxTotal, 0);
  assert.equal(web.grandTotal, 100);
});

test('suppliers/purchases: validation, totals, stock deltas, Firestore shape', () => {
  assert.equal(supplierError('', ''), 'اكتب اسم المورد.');
  assert.equal(supplierError('شركة النور', '0555123456'), '');
  const lines = [
    { productId: 'p1', productName: 'حليب', quantity: 10, unitCost: 6.5 },
    { productId: 'p1', productName: 'حليب', quantity: 5, unitCost: 6.5 },
    { productId: 'p2', productName: 'خبز', quantity: 20, unitCost: 1 },
  ];
  assert.equal(purchaseTotal(lines), 117.5);
  assert.equal(purchaseStockDeltas(lines).get('p1'), 15);
  assert.equal(purchaseError({ supplierId: '', lines }), 'اختر المورد أولاً.');
  assert.equal(purchaseError({ supplierId: 'sup_1', lines }), '');

  const supplierDoc = supplierToFirestore({
    id: 'sup_1', orgId: 'org_1', name: 'شركة النور', phone: '0555123456',
    notes: '', createdAt: '2026-12-29T10:00:00.000Z',
  });
  assert.deepEqual(Object.keys(supplierDoc).sort(),
    ['createdAt', 'id', 'name', 'notes', 'orgId', 'phone']);
  assert.equal(supplierFromFirestore('sup_1', 'org_1', supplierDoc).name, 'شركة النور');

  const purchaseDoc = purchaseToFirestore({
    id: 'pur_1', orgId: 'org_1', supplierId: 'sup_1', supplierName: 'شركة النور',
    invoiceNumber: 'INV-1', date: '2026-12-29', branchId: 'br_1', lines,
    total: 999, notes: '', createdByName: 'عبدالله',
    createdAt: '2026-12-29T10:00:00.000Z',
  });
  assert.equal(purchaseDoc.total, 117.5); // recomputed, never trusted
  assert.deepEqual(Object.keys(purchaseDoc).sort(), [
    'branchId', 'createdAt', 'createdByName', 'date', 'id', 'invoiceNumber',
    'lines', 'notes', 'orgId', 'supplierId', 'supplierName', 'total',
  ]);
  assert.equal(purchaseFromFirestore('pur_1', 'org_1', purchaseDoc).total, 117.5);
});

test('reports: returns subtract, unpaid credit is not revenue yet', () => {
  const sale = posSale({ id: 's1', grandTotal: 100 });
  const ret = order({
    id: 'r1', grandTotal: 30,
    notes: posNotes({ payment: 'cash', shiftId: 'shift_1', kind: 'return', ofOrder: 's1', cashier: 'عبدالله' }),
  });
  const creditPending = order({
    id: 'c1', grandTotal: 80, status: 'ready_for_pickup',
    notes: posNotes({ payment: 'credit', shiftId: 'shift_1', kind: 'sale', ofOrder: '', cashier: 'عبدالله' }),
  });
  const creditSettled = { ...creditPending, id: 'c2', status: 'completed' as const };
  assert.equal(orderSignedRevenue(sale), 100);
  assert.equal(orderSignedRevenue(ret), -30);
  assert.equal(orderSignedRevenue(creditPending), 0);
  assert.equal(orderSignedRevenue(creditSettled), 80);
  assert.equal(orderPaymentKind(ret), 'pos_return');
  assert.equal(orderPaymentKind(creditPending), 'pos_credit');
  assert.equal(computeReportStats([sale, ret, creditPending]).totalRevenue, 70);
});

test('phase 2 UI wiring is present in the cashier + product form', () => {
  const pos = readFileSync(new URL('../pages/org/sections/PosSection.tsx', import.meta.url), 'utf8');
  for (const needle of [
    'بحث الفواتير', 'فواتير آجلة غير مدفوعة', 'مرتجع هذا الصنف', 'استبدال',
    'إرسال واتساب', 'طباعة / PDF', 'المشتريات والموردون', 'حفظ فاتورة الشراء وزيادة المخزون',
    'بيع آجل', 'سداد نقدي',
  ]) {
    assert.ok(pos.includes(needle), `PosSection missing: ${needle}`);
  }
  const catalog = readFileSync(
    new URL('../pages/org/sections/CatalogAndMarketingSections.tsx', import.meta.url), 'utf8'
  );
  for (const needle of ['سعر التكلفة', 'ضريبة هذا المنتج', 'withCostTaxMarkers', 'withStockMarkers(']) {
    assert.ok(catalog.includes(needle), `Catalog missing: ${needle}`);
  }
});
