import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  heroPicks, inactiveCustomers, isWaiterCall, loyaltyCouponAudit,
  orgBackupJson, reviewPromptOrder, slowestHour, tableFromSearch,
  validGoogleReviewUrl, waiterCallError, waiterCallPayload, winbackWhatsappUrl,
  SECURITY_CHECKLIST,
} from '../services/growthFeatures';
import { normalizePosSettings } from '../services/posPhase3';
import type { Order } from '../types/metjar';

const order = (patch: Partial<Order>): Order => ({
  id: 'o1', orgId: 'org1', orderNumber: 'MJ-1', status: 'completed',
  customerName: 'عميل', customerPhone: '0501234567', grandTotal: 50,
  createdAt: '2026-12-01T12:00:00.000Z', notes: '', ...patch,
} as Order);

test('waiter call: table from QR, payload lands as appointment', () => {
  assert.equal(tableFromSearch('?table=٧'), '7');
  assert.equal(tableFromSearch('?table=0'), '');
  assert.equal(waiterCallError('', ''), 'اكتب رقم الطاولة.');
  assert.equal(waiterCallError('3', '123') !== '', true);
  const p = waiterCallPayload({ orgId: 'org1', branchId: 'b1', branchName: 'مجد', table: '7', phone: '', note: 'ماء', now: new Date(2027, 0, 1, 20, 5) });
  assert.equal(p.doctor, 'استدعاء نادل — طاولة 7');
  assert.equal(p.name, 'طاولة 7');
  assert.ok(isWaiterCall(p.doctor));
  assert.match(p.message, /ماء/);
});

test('google review: only real google hosts, only after completion', () => {
  assert.ok(validGoogleReviewUrl('https://g.page/r/abc/review'));
  assert.ok(validGoogleReviewUrl('https://www.google.com/maps/place/x'));
  assert.equal(validGoogleReviewUrl('https://google.com.evil.example/review'), '');
  assert.equal(validGoogleReviewUrl('http://g.page/r/abc'), '');
  assert.equal(reviewPromptOrder([order({ id: 'a', status: 'preparing' })], new Set()), '');
  assert.equal(reviewPromptOrder([order({ id: 'a' }), order({ id: 'b', createdAt: '2026-12-02T12:00:00.000Z' })], new Set(['b'])), 'a');
});

test('win-back: inactive customers + slowest hour + opt-out line', () => {
  const orders = [
    order({ id: 'a', createdAt: '2026-12-01T12:00:00.000Z' }),
    order({ id: 'b', customerPhone: '0509999999', createdAt: '2026-12-30T12:00:00.000Z' }),
  ];
  const inactive = inactiveCustomers(orders, 'org1', new Date('2027-01-01T12:00:00'));
  assert.equal(inactive.length, 1);
  assert.equal(inactive[0].daysAway, 31);
  const url = winbackWhatsappUrl(inactive[0], 'برستد', 'خصم 10٪');
  assert.match(decodeURIComponent(url), /إيقاف/);
  assert.ok(slowestHour(orders, 'org1'));
});

test('audit: coupon over cap/terms and points over-redeemed flagged', () => {
  const settings = normalizePosSettings({
    loyaltyEnabled: true,
    coupons: [{ id: 'c1', label: 'افتتاح', codeHash: 'x'.repeat(64), type: 'percent', value: 10, minSubtotal: 0, maxUses: 1, startDate: '', endDate: '', isActive: true, createdAt: '' }],
  });
  const orders = [
    order({ id: 'a', notes: '[loy:lp=10;lr=50;cp=c1;cd=40]' }),
    order({ id: 'b', notes: '[loy:cp=c1;cd=5]' }),
  ];
  const kinds = loyaltyCouponAudit(orders, 'org1', settings).map((f) => f.kind);
  assert.ok(kinds.includes('coupon_over_cap'));
  assert.ok(kinds.includes('coupon_discount_over_terms'));
  assert.ok(kinds.includes('points_over_redeemed'));
  assert.equal(SECURITY_CHECKLIST.length, 14);
});

test('backup + hero picks', () => {
  const json = JSON.parse(orgBackupJson({ orgName: 'x', exportedAt: '2027-01-01', products: [1], categories: [], branches: [], orders: [], customers: [] }));
  assert.equal(json.counts.products, 1);
  const picks = heroPicks([
    { id: '1', name: 'أ', imageUrl: 'https://x/y.jpg', price: 10, isFeatured: true },
    { id: '2', name: 'ب', price: 5, isFeatured: true },
    { id: '3', name: 'ج', imageUrl: 'https://x/z.jpg', price: 5 },
  ]);
  assert.deepEqual(picks.map((p) => p.id), ['1']);
});
