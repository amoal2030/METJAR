import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  adjustStockDescription, areasForBranch, changeDue, deliveryAreaError,
  isLowStock, isOutOfStock, normalizeArabicSearch, parseDelimitedText,
  parsePosMarker, parseXlsx, posNotes, posTerms, productLowThreshold,
  productStock, productUnit, rowsToImport, searchSuggestions, shiftTotals,
  smartSearchMatch, stripGroceryMarkers, withStockMarkers, withUnitMarker,
} from '../services/groceryPos';
import { productBarcode, withBarcodeMarker } from '../services/businessTypes';
import { decodeSiteContent, encodeSiteContent, emptySiteContent } from '../services/siteContent';

test('unit and stock markers round-trip, coexist with barcode, never show raw', () => {
  const desc = withBarcodeMarker(
    withStockMarkers(withUnitMarker('حليب طازج', 'piece'), 48, 5),
    '6281000012345'
  );
  assert.equal(productUnit(desc), 'piece');
  assert.equal(productStock(desc), 48);
  assert.equal(productLowThreshold(desc), 5);
  assert.equal(productBarcode(desc), '6281000012345');
  assert.equal(stripGroceryMarkers(desc.replace(/\s*\[barcode:[^\]]*\]/, '')), 'حليب طازج');
  assert.equal(productStock('بلا تتبع'), null);
  assert.equal(withStockMarkers(desc, null).includes('[stock:'), false);
});

test('stock sync: sale decrements, return restocks, never below zero', () => {
  const desc = withStockMarkers('طماطم', 3, 5);
  assert.equal(isLowStock(desc), true);
  const sold = adjustStockDescription(desc, -3);
  assert.equal(sold.stock, 0);
  assert.equal(isOutOfStock(sold.description), true);
  assert.equal(adjustStockDescription(sold.description, -1).stock, 0);
  assert.equal(adjustStockDescription(sold.description, 2).stock, 2);
  assert.equal(adjustStockDescription('غير متتبع', -1).changed, false);
});

test('Arabic smart search: hamza, taa marbuta, typos, barcode, suggestions', () => {
  assert.equal(normalizeArabicSearch('ألبان'), 'البان');
  assert.equal(smartSearchMatch('البان', 'ألبان وأجبان'), true);
  assert.equal(smartSearchMatch('حليب', 'حليب طازج كامل الدسم'), true);
  assert.equal(smartSearchMatch('حليبب', 'حليب طازج'), true);
  assert.equal(smartSearchMatch('قهوه', 'قهوة عربية'), true);
  assert.equal(smartSearchMatch('6281000', 'حليب', '6281000012345'), true);
  assert.equal(smartSearchMatch('شوكولاتة', 'حليب طازج'), false);
  assert.deepEqual(
    searchSuggestions('حل', ['حليب طازج', 'حليب رائب', 'خبز']),
    ['حليب طازج', 'حليب رائب']
  );
});

test('CSV import: Arabic headers, quoted cells, validation errors', () => {
  const rows = rowsToImport(parseDelimitedText(
    'الاسم,الباركود,السعر,الكمية,التصنيف,الوحدة,الوصف\r\n' +
    '"حليب, طازج",6281000012345,7.50,48,ألبان,حبة,كامل الدسم\r\n' +
    'طماطم,6281000098765,4,30,خضار,كيلو,\r\n' +
    ',123,abc,,عام,,\r\n'
  ));
  assert.equal(rows.length, 3);
  assert.equal(rows[0].name, 'حليب, طازج');
  assert.equal(rows[0].price, 7.5);
  assert.equal(rows[0].quantity, 48);
  assert.equal(rows[0].unit, 'piece');
  assert.equal(rows[1].unit, 'kg');
  assert.notEqual(rows[2].error, '');
});

test('Excel xlsx import reads a real workbook', async () => {
  const buffer = readFileSync(new URL('./fixtures/products.xlsx', import.meta.url));
  const rows = rowsToImport(await parseXlsx(buffer.buffer.slice(
    buffer.byteOffset, buffer.byteOffset + buffer.byteLength
  ) as ArrayBuffer));
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, 'حليب طازج');
  assert.equal(rows[0].barcode, '6281000012345');
  assert.equal(rows[0].price, 7.5);
  assert.equal(rows[1].unit, 'kg');
  assert.equal(rows.every((r) => !r.error), true);
});

test('delivery areas: branch filter, min order, siteJson round-trip', () => {
  const areas = [
    { name: 'النرجس', minOrder: 50, fee: 15, branchId: '' },
    { name: 'الياسمين', minOrder: 30, fee: 10, branchId: 'br2' },
  ];
  assert.deepEqual(areasForBranch(areas, 'br1').map((a) => a.name), ['النرجس']);
  assert.equal(areasForBranch(areas, 'br2').length, 2);
  assert.match(deliveryAreaError(areas[0], 40), /الحد الأدنى/);
  assert.equal(deliveryAreaError(areas[0], 60), '');
  const decoded = decodeSiteContent(encodeSiteContent({ ...emptySiteContent(), deliveryAreas: areas }));
  assert.deepEqual(decoded.deliveryAreas, areas);
});

test('POS wording per activity: hospital bills, others sell', () => {
  assert.equal(posTerms('hospital').titleAr, 'استقبال وفوترة');
  assert.equal(posTerms('grocery').titleAr, 'كاشير البقالة');
  assert.equal(posTerms('restaurant').itemAr, 'وجبة');
  assert.equal(posTerms('pharmacy').titleAr, 'كاشير الصيدلية');
  assert.equal(posTerms('bakery').titleAr, 'كاشير المخبز');
  assert.equal(posTerms('general').titleAr, 'الكاشير POS');
});

test('POS marker, shift totals and change', () => {
  const notes = posNotes({ payment: 'cash', shiftId: 'shift_1', kind: 'sale', ofOrder: '', cashier: 'عبدالله' }, 'دفع نقدي');
  const marker = parsePosMarker(notes);
  assert.equal(marker?.payment, 'cash');
  assert.equal(marker?.shiftId, 'shift_1');
  assert.equal(marker?.cashier, 'عبدالله');
  const totals = shiftTotals([
    { notes, grandTotal: 100, status: 'completed' },
    { notes: posNotes({ payment: 'card', shiftId: 'shift_1', kind: 'sale', ofOrder: '', cashier: 'عبدالله' }), grandTotal: 50, status: 'completed' },
    { notes: posNotes({ payment: 'cash', shiftId: 'shift_1', kind: 'return', ofOrder: 'MJ-X', cashier: 'عبدالله' }), grandTotal: 20, status: 'completed' },
    { notes: 'طلب عادي', grandTotal: 999, status: 'completed' },
  ], 'shift_1');
  assert.deepEqual(totals, { sales: 150, cash: 100, card: 50, returns: 20, cashReturns: 20, cardReturns: 0, creditPending: 0, count: 2 });
  assert.equal(changeDue(73.5, 100), 26.5);
  assert.equal(changeDue(73.5, 50), null);
});

test('POS notes always within rules 500 cap, marker parseable (84-char cart)', () => {
  // محمد 2026-12-29 18:15: notes were exactly 84 chars — under
  // the 500 cap, so not the rejecting condition; still, a long
  // cashier name / shift / extra must never exceed it.
  const exact = posNotes(
    { payment: 'cash', shiftId: 'no-shift', kind: 'sale', ofOrder: '', cashier: 'محمد الكامل' },
    'دفع نقدي عند الكاشير'
  );
  assert.equal(exact.length, 84);
  assert.equal(parsePosMarker(exact)?.payment, 'cash');
  const huge = posNotes(
    { payment: 'card', shiftId: 'shift|]'.repeat(60), kind: 'sale', ofOrder: '', cashier: 'ك'.repeat(600) },
    'ن'.repeat(900)
  );
  assert.ok(huge.length <= 500);
  assert.equal(parsePosMarker(huge)?.payment, 'card');
  assert.ok(parsePosMarker(huge)?.shiftId);
});

test('wiring: POS for every activity, sync hooks, honest external note', () => {
  const dashboard = readFileSync(new URL('../pages/org/OrgDashboard.tsx', import.meta.url), 'utf8');
  const pos = readFileSync(new URL('../pages/org/sections/PosSection.tsx', import.meta.url), 'utf8');
  const context = readFileSync(new URL('../contexts/PlatformContext.tsx', import.meta.url), 'utf8');
  const storefront = readFileSync(new URL('../pages/storefront/CustomerStorefront.tsx', import.meta.url), 'utf8');
  const rules = readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8');
  assert.match(dashboard, /id: 'pos'/);
  assert.match(pos, /فودكس أو قيود أو رواء/);
  assert.match(pos, /غير مربوط الآن/);
  assert.match(pos, /HospitalBilling/);
  assert.match(context, /adjustStockDescription/);
  assert.match(storefront, /إعادة طلب هذه السلة بضغطة/);
  assert.match(storefront, /حي التوصيل/);
  assert.match(storefront, /إضافة سريعة/);
  assert.match(rules, /Delivery neighborhoods/);
  assert.match(rules, /Stock sync/);
});
