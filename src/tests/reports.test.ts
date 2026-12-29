import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Order } from '../types/metjar';
import {
  computeAppointmentsReport,
  computeDetailedReport,
  filterReportOrdersFull,
  percentChange,
  previousRange,
  reportPeriodRange,
} from '../utils/reportLogic';
import { buildReportPrintHtml, buildXlsx, crc32 } from '../utils/reportExport';
import { posPaymentLabel } from '../services/groceryPos';

function order(partial: Partial<Order>): Order {
  return {
    id: 'ord_1', orderNumber: 'MJ-1', idempotencyKey: 'k', orgId: 'org_1',
    storeSlug: 'store', branchId: 'br_1', branchName: 'الرئيسي',
    customerId: 'c1', customerUid: 'u1', customerName: 'أحمد',
    customerPhone: '0500000000', customerAddress: '', fulfillmentType: 'pickup',
    items: [{
      productId: 'prd_1', productName: 'بيتزا تونا', quantity: 2, unitBasePrice: 15,
      optionsTotal: 0, addonsTotal: 0, discountPerUnit: 0, lineTotal: 30,
      selectedOptions: [], selectedAddons: [],
    }],
    subtotal: 30, discountTotal: 0, deliveryFee: 0, grandTotal: 30,
    status: 'completed', paymentStatus: 'unpaid_cod', paymentMethod: 'cash_on_delivery',
    notes: '', createdAt: new Date(2026, 11, 26, 13, 30).toISOString(),
    updatedAt: new Date(2026, 11, 26, 13, 30).toISOString(), timeline: [],
    ...partial,
  };
}

const catalog = {
  products: [{ id: 'prd_1', categoryId: 'cat_1' }],
  categories: [{ id: 'cat_1', name: 'بيتزا' }],
};

test('reports: one-tap periods and previous range', () => {
  const now = new Date(2026, 11, 26, 10, 0);
  assert.deepEqual(reportPeriodRange('today', now), { fromDate: '2026-12-26', toDate: '2026-12-26' });
  assert.deepEqual(reportPeriodRange('week', now), { fromDate: '2026-12-20', toDate: '2026-12-26' });
  assert.deepEqual(reportPeriodRange('month', now), { fromDate: '2026-12-01', toDate: '2026-12-26' });
  assert.deepEqual(reportPeriodRange('year', now), { fromDate: '2026-01-01', toDate: '2026-12-26' });
  assert.deepEqual(
    previousRange({ fromDate: '2026-12-20', toDate: '2026-12-26' }),
    { fromDate: '2026-12-13', toDate: '2026-12-19' }
  );
  assert.equal(percentChange(150, 100), 50);
  assert.equal(percentChange(50, 100), -50);
  assert.equal(percentChange(10, 0), null);
  assert.equal(percentChange(0, 0), 0);
});

test('reports: detailed indicators from real orders, cancelled excluded', () => {
  const orders = [
    order({ id: 'a', grandTotal: 30 }),
    order({
      id: 'b', grandTotal: 70, customerName: 'سارة', customerPhone: '0511111111',
      paymentMethod: 'moyasar', paymentStatus: 'paid_verified',
      branchId: 'br_2', branchName: 'فرع ثانٍ',
      createdAt: new Date(2026, 11, 26, 13, 45).toISOString(),
    }),
    order({ id: 'c', grandTotal: 999, status: 'cancelled' }),
  ];
  const report = computeDetailedReport(orders, catalog, { fromDate: '2026-12-01', toDate: '2026-12-26' });
  assert.equal(report.stats.totalRevenue, 100);
  assert.equal(report.stats.countedCount, 2);
  assert.equal(report.cancelledCount, 1);
  assert.ok(Math.abs(report.cancellationRate - 33.333) < 0.01);
  assert.deepEqual(report.cod, { orders: 1, revenue: 30 });
  assert.deepEqual(report.electronic, { orders: 1, revenue: 70 });
  assert.equal(report.topProducts[0].name, 'بيتزا تونا');
  assert.equal(report.topProducts[0].qty, 4);
  assert.equal(report.topCategories[0].name, 'بيتزا');
  assert.equal(report.topCustomers[0].name, 'سارة');
  assert.equal(report.topBranches.length, 2);
  assert.equal(report.peakHour?.hour, 13);
  assert.equal(report.peakHour?.orders, 2);
  assert.equal(report.seriesGranularity, 'day');
  assert.equal(report.series.find((p) => p.label === '2026-12-26')?.revenue, 100);

  const yearly = computeDetailedReport(orders, catalog, { fromDate: '2026-01-01', toDate: '2026-12-26' });
  assert.equal(yearly.seriesGranularity, 'month');
  assert.equal(yearly.series.length, 12);
  assert.equal(yearly.series.find((p) => p.label === '2026-12')?.revenue, 100);
});

test('reports: payment filter separates COD from electronic', () => {
  const orders = [
    order({ id: 'cod' }),
    order({ id: 'elec', paymentMethod: 'moyasar_test' }),
  ];
  const base = { branchId: 'all', status: 'all', fromDate: '2026-12-01', toDate: '2026-12-31' };
  assert.deepEqual(
    filterReportOrdersFull(orders, 'org_1', { ...base, payment: 'cod' }).map((o) => o.id),
    ['cod']
  );
  assert.deepEqual(
    filterReportOrdersFull(orders, 'org_1', { ...base, payment: 'electronic' }).map((o) => o.id),
    ['elec']
  );
});

test('reports: hospital appointments in their own terms', () => {
  const report = computeAppointmentsReport(
    [
      { branchId: 'br_1', status: 'confirmed', doctor: 'د. خالد', date: '2026-12-26', createdAt: '' },
      { branchId: 'br_1', status: 'cancelled', doctor: 'د. خالد', date: '2026-12-26', createdAt: '' },
      { branchId: 'br_2', status: 'pending', doctor: 'د. نورة', date: '2026-12-27', createdAt: '' },
      { branchId: 'br_1', status: 'pending', doctor: 'د. نورة', date: '2026-11-01', createdAt: '' },
    ],
    { branchId: 'all', range: { fromDate: '2026-12-01', toDate: '2026-12-31' } }
  );
  assert.equal(report.total, 3);
  assert.equal(report.topDoctors[0].name, 'د. خالد');
  assert.ok(Math.abs(report.cancelledRate - 33.333) < 0.01);
});

test('reports: real multi-sheet xlsx bytes', () => {
  const bytes = buildXlsx([
    { name: 'ملخص', headers: ['المؤشر', 'القيمة'], rows: [['صافي المبيعات', 100], ['الطلبات', 2]] },
    { name: 'طلبات', headers: ['رقم الطلب', 'الإجمالي'], rows: [['MJ-1', 30]] },
  ]);
  // ZIP signature + end-of-central-directory present.
  assert.deepEqual(Array.from(bytes.slice(0, 4)), [0x50, 0x4b, 0x03, 0x04]);
  const text = new TextDecoder().decode(bytes);
  assert.ok(text.includes('xl/workbook.xml'));
  assert.ok(text.includes('xl/worksheets/sheet1.xml'));
  assert.ok(text.includes('xl/worksheets/sheet2.xml'));
  assert.ok(text.includes('ملخص'));
  assert.ok(text.includes('صافي المبيعات'));
  assert.ok(text.includes('rightToLeft="1"'));
  assert.ok(text.includes('<v>100</v>'));
  assert.equal(crc32(new TextEncoder().encode('123456789')), 0xcbf43926);
});

test('reports: clean A4 print document with org identity and chart', () => {
  const html = buildReportPrintHtml({
    orgName: 'مؤسسة طعمية جاد',
    periodLabel: 'شهري',
    rangeLabel: '2026-12-01 ← 2026-12-26',
    generatedAtLabel: 'الآن',
    summary: [{ label: 'صافي المبيعات', value: '100.00 ر.س', change: '+50.0٪ عن الفترة السابقة' }],
    series: [
      { label: '2026-12-25', orders: 1, revenue: 30 },
      { label: '2026-12-26', orders: 2, revenue: 70 },
    ],
    seriesTitle: 'المبيعات اليومية',
    tables: [{ title: 'أفضل المنتجات', headers: ['المنتج', 'مبيعات'], rows: [['بيتزا تونا', '60.00 ر.س']] }],
  });
  assert.ok(html.includes('@page { size: A4'));
  assert.ok(html.includes('مؤسسة طعمية جاد'));
  assert.ok(html.includes('dir="rtl"'));
  assert.ok(html.includes('بيتزا تونا'));
  assert.ok(html.includes('class="bar"'));
});


test('reports: POS cash/card sales are paid at cashier, never COD unpaid', () => {
  const cash = order({
    id: 'pos-cash', grandTotal: 10,
    notes: '[pos:cash|shift_1|sale] كاشير موقعي الإلكتروني — محمد — دفع نقدي عند الكاشير',
  });
  const card = order({
    id: 'pos-card', grandTotal: 20,
    notes: '[pos:card|shift_1|sale] كاشير موقعي الإلكتروني — محمد — دفع بطاقة عند الكاشير (يدوي)',
  });
  const report = computeDetailedReport([cash, card], catalog, { fromDate: '2026-12-01', toDate: '2026-12-26' });
  assert.deepEqual(report.cod, { orders: 0, revenue: 0 });
  assert.deepEqual(report.posCash, { orders: 1, revenue: 10 });
  assert.deepEqual(report.posCard, { orders: 1, revenue: 20 });
  assert.equal(posPaymentLabel(cash.notes)?.ar, 'نقدي مدفوع عند الكاشير');
  assert.equal(posPaymentLabel(card.notes)?.ar, 'بطاقة يدوية مدفوعة عند الكاشير');
  assert.equal(posPaymentLabel('طلب عادي'), null);
});

test('reports: a return un-sells orders and pieces alike (no «6 طلب · 4 قطعة»)', () => {
  const sale = order({ id: 's1', notes: '[pos:cash|shift1|sale] كاشير موقعي الإلكتروني — محمد' });
  const ret = order({
    id: 'r1', notes: '[pos:cash|shift1|return|ord_s1] كاشير موقعي الإلكتروني — محمد',
    items: [{
      productId: 'prd_1', productName: 'بيتزا تونا', quantity: 1, unitBasePrice: 15,
      optionsTotal: 0, addonsTotal: 0, discountPerUnit: 0, lineTotal: 15,
      selectedOptions: [], selectedAddons: [],
    }],
    subtotal: 15, grandTotal: 15,
  });
  const report = computeDetailedReport([sale, ret], catalog, { fromDate: '2026-12-01', toDate: '2026-12-26' });
  // Net: one order sold 2 pieces, one return took 1 back.
  assert.equal(report.topCategories[0].orders, 0);
  assert.equal(report.topCategories[0].qty, 1);
  assert.equal(report.topCategories[0].revenue, 15);
  assert.equal(report.topProducts[0].orders, 0);
  assert.equal(report.topProducts[0].qty, 1);
});
