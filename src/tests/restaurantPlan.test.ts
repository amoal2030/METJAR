import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  allergenLabel, branchDirectionsUrl, branchMapEmbedUrl, catalogAllergens,
  isFoodBusiness, productAllergens, productWithoutAllergens, stripAllergenMarker,
  supportsTableBooking, tableBookingLabel, tableBookingWhatsappLines,
  validateTableBooking, whatsappNumberForPhone, withAllergenMarker,
} from '../services/restaurantPlan';
import { productBarcode, stripBarcodeMarker, withBarcodeMarker } from '../services/businessTypes';

test('allergen marker round-trips and never shows raw', () => {
  const desc = withAllergenMarker('برجر لحم بصوص خاص', ['nuts', 'milk', 'nuts', 'bogus']);
  assert.deepEqual(productAllergens(desc), ['nuts', 'milk']);
  assert.equal(stripAllergenMarker(desc), 'برجر لحم بصوص خاص');
  assert.equal(withAllergenMarker(desc, []), 'برجر لحم بصوص خاص');
  assert.equal(allergenLabel('gluten', 'ar'), 'جلوتين');
  assert.equal(allergenLabel('sesame', 'en'), 'Sesame');
});

test('allergen and barcode markers coexist (barcode stays last)', () => {
  const desc = withBarcodeMarker(withAllergenMarker('كيك', ['egg', 'gluten']), '6280000000000');
  assert.equal(productBarcode(desc), '6280000000000');
  assert.deepEqual(productAllergens(desc), ['egg', 'gluten']);
  assert.equal(stripAllergenMarker(stripBarcodeMarker(desc)), 'كيك');
});

test('«بدون…» filter and catalog allergens', () => {
  const a = withAllergenMarker('سلطة', ['nuts']);
  const b = withAllergenMarker('شوربة', ['milk']);
  assert.equal(productWithoutAllergens(a, ['nuts']), false);
  assert.equal(productWithoutAllergens(b, ['nuts']), true);
  assert.equal(productWithoutAllergens(a, []), true);
  assert.deepEqual(catalogAllergens([a, b, 'عادي']).map((x) => x.id), ['nuts', 'milk']);
});

test('table booking validation: future, phone, guests', () => {
  const now = new Date('2026-12-27T12:00:00');
  const ok = { name: 'محمد', phone: '0541821068', date: '2026-12-28', time: '20:00', guests: 4, note: '' };
  assert.equal(validateTableBooking(ok, now), '');
  assert.match(validateTableBooking({ ...ok, date: '2026-12-26' }, now), /قادمين/);
  assert.match(validateTableBooking({ ...ok, phone: '123' }, now), /جوال/);
  assert.match(validateTableBooking({ ...ok, guests: 0 }, now), /الأشخاص/);
  assert.match(validateTableBooking({ ...ok, guests: 99 }, now), /الأشخاص/);
  assert.equal(tableBookingLabel(1), 'حجز طاولة — 1 شخص');
  assert.equal(tableBookingLabel(2), 'حجز طاولة — 2 شخصان');
  assert.equal(tableBookingLabel(6), 'حجز طاولة — 6 أشخاص');
  const lines = tableBookingWhatsappLines('برستد مشوار', 'بروستد', { ...ok, note: 'جلسة خارجية' });
  assert.match(lines.join('\n'), /حجز طاولة — برستد مشوار \(بروستد\)/);
  assert.match(lines.join('\n'), /عدد الأشخاص: 4/);
  assert.match(lines.join('\n'), /جلسة خارجية/);
});

test('branch map embed and directions from address', () => {
  assert.match(branchMapEmbedUrl('الرياض حي النرجس'), /google\.com\/maps\?q=.*output=embed/);
  assert.match(branchDirectionsUrl('الرياض حي النرجس'), /google\.com\/maps\/dir\/\?api=1&destination=/);
  assert.equal(branchMapEmbedUrl(''), '');
  assert.equal(branchDirectionsUrl('', 'https://maps.app.goo.gl/x'), 'https://maps.app.goo.gl/x');
});

test('food profiles and whatsapp normalization', () => {
  assert.equal(isFoodBusiness('restaurant'), true);
  assert.equal(isFoodBusiness('hospital'), false);
  assert.equal(supportsTableBooking('buffet'), true);
  assert.equal(supportsTableBooking('bakery'), false);
  assert.equal(whatsappNumberForPhone('0541821068'), '966541821068');
  assert.equal(whatsappNumberForPhone('0112345678'), '');
});

test('storefront and dashboard wire the restaurant plan', () => {
  const storefront = readFileSync(new URL('../pages/storefront/CustomerStorefront.tsx', import.meta.url), 'utf8');
  assert.match(storefront, /RestaurantExtras/);
  assert.match(storefront, /بدون \$\{a\.ar\}/);
  assert.match(storefront, /get\('branch'\)/);
  const extras = readFileSync(new URL('../pages/storefront/RestaurantExtras.tsx', import.meta.url), 'utf8');
  assert.match(extras, /createAppointmentRequest/);
  assert.match(extras, /احجز طاولتك/);
  assert.match(extras, /الاتجاهات إلى الفرع/);
  const catalog = readFileSync(new URL('../pages/org/sections/CatalogAndMarketingSections.tsx', import.meta.url), 'utf8');
  assert.match(catalog, /مكونات الحساسية في هذا الطبق/);
  const branches = readFileSync(new URL('../pages/org/sections/StoreAndBranchesSections.tsx', import.meta.url), 'utf8');
  assert.match(branches, /MenuQrCard/);
  const qr = readFileSync(new URL('../components/org/MenuQrCard.tsx', import.meta.url), 'utf8');
  assert.match(qr, /تنزيل ملصق QR/);
  assert.match(qr, /طباعة الملصق/);
  assert.match(qr, /\?branch=/);
});

test('restaurant optional sections are opt-in and menu comes first', () => {
  const storefront = readFileSync(new URL('../pages/storefront/CustomerStorefront.tsx', import.meta.url), 'utf8');
  assert.match(storefront, /featured: 10, menu: 20/);
  assert.match(storefront, /showTableBooking=\{optionalSectionEnabled\(siteContent, 'tableBooking'\)\}/);
  assert.match(storefront, /optionalSectionEnabled\(siteContent, 'customOrder'\)/);
  const editor = readFileSync(new URL('../pages/org/sections/SiteContentSection.tsx', import.meta.url), 'utf8');
  // The organization itself decides (محمد 2026-12-27 correction):
  // clear switches, saved at once, no platform-owner control.
  assert.match(editor, /أنت تحدد ما يظهر في صفحتك/);
  assert.match(editor, /المناسبات والحجز العام/);
  assert.match(editor, /يُحفظ تلقائياً دون زر حفظ/);
  assert.match(editor, /ظهر القسم الآن في صفحتك/);
  assert.match(editor, /role="switch"/);
  assert.match(editor, /غير مفعّل — محذوف من صفحتك/);
});
