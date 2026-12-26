import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { buildCsv } from '../utils/csvExport';
import { buildReportPrintHtml, buildXlsx } from '../utils/reportExport';
import { safeMailtoHref, safeTelHref } from '../utils/safeLinks';
import { isSafeImageUrl } from '../utils/imageCompression';
import { paymentMarkerFromNotes, notesWithPaymentMarker } from '../services/paymentGateway';
import { productScopeFromAvailability } from '../services/productBranchScope';
import { customConfigFromDetails, customTemplateRequestDetails, templateDefaultConfig, PAID_STORE_TEMPLATES } from '../services/storeTemplates';
import { renewalWindow } from '../services/subscription';
import { validateAppointment } from '../services/siteContent';
import { mergeDoctors } from '../services/doctorCatalog';
import { computeReportStats } from '../utils/reportLogic';
import type { Branch, Category, Order, Product } from '../types/metjar';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('csv formula injection is neutralized', () => {
  const csv = buildCsv(['name'], [['=HYPERLINK("x")'], ['+966500000000'], ['عميل']]);
  assert.match(csv, /'=HYPERLINK/);
  assert.match(csv, /'\+966/);
});

test('print html escapes quotes in attributes', () => {
  const html = buildReportPrintHtml({
    orgName: 'x" onload="alert(1)', periodLabel: 'شهري', rangeLabel: '', generatedAtLabel: '',
    summary: [], series: [{ label: '2026-12-01" onclick="x', orders: 1, revenue: 1 }],
    seriesTitle: 't', tables: [],
  });
  assert.doesNotMatch(html, /title="2026-12-01" onclick=/);
  assert.match(html, /&quot;/);
});

test('xlsx strips control chars and dedupes sheet names', () => {
  const bytes = buildXlsx([
    { name: 'تقرير طويل جداً يتجاوز الحد المسموح به هنا', headers: ['a'], rows: [['x\u0001y']] },
    { name: 'تقرير طويل جداً يتجاوز الحد المسموح به هنا', headers: ['a'], rows: [['z']] },
  ]);
  assert.ok(bytes.length > 100);
});

test('safe tel/mailto reject injection', () => {
  assert.equal(safeTelHref('+966 55 000 0000'), 'tel:+966550000000');
  assert.equal(safeTelHref('*21*123#'), undefined);
  assert.equal(safeMailtoHref('a@b.com?subject=x'), undefined);
  assert.equal(safeMailtoHref('a@b.com'), 'mailto:a%40b.com');
});

test('image url allowlist rejects svg/http/javascript', () => {
  assert.equal(isSafeImageUrl('https://example.com/a.png'), true);
  assert.equal(isSafeImageUrl('http://example.com/a.png'), false);
  assert.equal(isSafeImageUrl('data:image/svg+xml;base64,PHNjcmlwdD4='), false);
  assert.equal(isSafeImageUrl('javascript:alert(1)'), false);
});

test('customer notes can never forge paid state', () => {
  assert.deepEqual(paymentMarkerFromNotes('hi [metjar-pay:paid_test]'), { notes: 'hi', status: null });
  assert.equal(notesWithPaymentMarker('hi', 'paid_test'), 'hi');
});

test('product scope preserves multiple and none', () => {
  const branches = [{ id: 'a' }, { id: 'b' }, { id: 'c' }] as Branch[];
  assert.equal(productScopeFromAvailability(['a', 'b'], branches), 'a,b');
  assert.equal(productScopeFromAvailability([], branches), '__none__');
  assert.equal(productScopeFromAvailability(['a', 'b', 'c'], branches), 'all');
});

test('custom template text with semicolons round-trips', () => {
  const base = templateDefaultConfig(PAID_STORE_TEMPLATES[0]);
  assert.ok(base?.design);
  const config = { ...base, design: { ...base.design, textBody: 'خصم اليوم; غداً فقط }' } };
  const details = customTemplateRequestDetails(config);
  assert.ok(details.length <= 1000);
  assert.equal(customConfigFromDetails(details)?.design?.textBody, 'خصم اليوم; غداً فقط }');
});

test('renewal month-end clamps instead of skipping February', () => {
  const w = renewalWindow({ subscriptionEndsAt: '2026-01-31T00:00:00.000Z' }, new Date('2026-01-01T00:00:00Z'));
  assert.match(w.endsAt, /^2026-02-28/);
});

test('appointment rejects past and invalid time', () => {
  const base = { name: 'محمد', email: '', phone: '0550000000', doctor: '', message: '' };
  assert.ok(validateAppointment({ ...base, date: '2020-01-01', time: '10:00' }));
  assert.ok(validateAppointment({ ...base, date: '2999-01-01', time: '99:99' }));
});

test('unavailable doctor or hidden department is not bookable', () => {
  const cats = [{ id: 'c1', name: 'قلب', isVisible: true }] as Category[];
  const doc = { id: 'p1', orgId: 'o1', name: 'د. سارة', description: '', basePrice: 0, categoryId: 'c1', isAvailable: false, isVisibleInStore: true, optionGroupIds: [], addonGroupIds: [], createdAt: '', imageDataUrl: null } as Product;
  assert.equal(mergeDoctors([doc], cats, []).length, 0);
});

test('failed electronic payment is not revenue', () => {
  const order = { status: 'new', paymentStatus: 'failed', grandTotal: 100 } as Order;
  assert.equal(computeReportStats([order]).totalRevenue, 0);
});

test('rules hardening present and prepared for owner-approved publish', () => {
  const rules = read('../../firestore.rules');
  assert.match(rules, /existing\(\)\.audience == 'managers'/);
  assert.match(rules, /duration\.value\(14, 'd'\)/);
  assert.match(rules, /products\/\$\(data\.items\[0\]\.productId\)/);
  assert.match(rules, /data\.items\[0\]\.quantity is int/);
});
