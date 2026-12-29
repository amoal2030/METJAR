/**
 * Grocery/supermarket plan + built-in POS cashier for EVERY activity
 * (محمد 2026-12-27: «الكاشير POS والمزامنة والأشياء المهمة لجميع
 * النشاط»). Everything rides within the published Firestore rules:
 *  - unit + stock ride in the product description as markers (same
 *    pattern as barcode/allergens, never shown raw);
 *  - a POS sale is a real order (pickup, cash-on-delivery shape)
 *    whose notes carry a [pos:...] marker, walked through the normal
 *    lifecycle to completed, so it lands in orders/reports and stock
 *    is decremented on confirmation — the same hook online orders
 *    use, which is what keeps cashier, storefront and stock in sync;
 *  - delivery areas ride in palette.siteJson (see siteContent).
 * This is موقعي الإلكتروني built-in cashier. Linking an external system
 * (Foodics/Qoyod/Rewaa) needs that vendor's API + an agreement and
 * is NOT claimed here.
 */
import type { BusinessTypeId } from './businessTypes';

/* ---------------- Units & stock markers ---------------- */

export type SaleUnit = 'piece' | 'carton' | 'kg' | 'liter' | 'pack' | 'box';

export const SALE_UNITS: Array<{ id: SaleUnit; ar: string; en: string; perAr: string }> = [
  { id: 'piece', ar: 'حبة', en: 'Piece', perAr: 'للحبة' },
  { id: 'carton', ar: 'كرتون', en: 'Carton', perAr: 'للكرتون' },
  { id: 'kg', ar: 'كيلو', en: 'Kg', perAr: 'للكيلو' },
  { id: 'liter', ar: 'لتر', en: 'Liter', perAr: 'للتر' },
  { id: 'pack', ar: 'عبوة', en: 'Pack', perAr: 'للعبوة' },
  { id: 'box', ar: 'علبة', en: 'Box', perAr: 'للعلبة' },
];

const UNIT_IDS = new Set(SALE_UNITS.map((u) => u.id));
const UNIT_MARKER = /\s*\[unit:([a-z]{2,10})\]/;
const STOCK_MARKER = /\s*\[stock:([0-9]+(?:\.[0-9]{1,3})?)\]/;
const LOW_MARKER = /\s*\[low:([0-9]+(?:\.[0-9]{1,3})?)\]/;
/** Cost price + per-product tax percent markers (POS phase 2,
 * محمد 2026-12-29): same description-marker pattern as stock/unit so
 * they save within the published rules. Display paths strip them via
 * stripGroceryMarkers; honest limit: the product document itself is
 * readable by storefront visitors, so a cost marker is not a secret
 * from someone querying Firestore directly (see phase-2 report). */
const COST_MARKER = /\s*\[cost:([0-9]+(?:\.[0-9]{1,2})?)\]/;
const PTAX_MARKER = /\s*\[ptax:([0-9]+(?:\.[0-9]{1,2})?)\]/;

export function productUnit(description: string | null | undefined): SaleUnit | '' {
  const raw = description?.match(UNIT_MARKER)?.[1] ?? '';
  return UNIT_IDS.has(raw as SaleUnit) ? (raw as SaleUnit) : '';
}
export function unitLabel(unit: string, language: 'ar' | 'en'): string {
  const found = SALE_UNITS.find((u) => u.id === unit);
  return found ? (language === 'ar' ? found.ar : found.en) : '';
}
export function unitPerLabel(unit: string): string {
  return SALE_UNITS.find((u) => u.id === unit)?.perAr ?? '';
}

/** Tracked stock, or null when the product does not track stock. */
export function productStock(description: string | null | undefined): number | null {
  const raw = description?.match(STOCK_MARKER)?.[1];
  if (raw === undefined) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}
/** Low-stock alert threshold (default 5 when stock is tracked). */
export function productLowThreshold(description: string | null | undefined): number {
  const raw = description?.match(LOW_MARKER)?.[1];
  const n = raw === undefined ? NaN : Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : 5;
}
export function isLowStock(description: string | null | undefined): boolean {
  const stock = productStock(description);
  return stock !== null && stock > 0 && stock <= productLowThreshold(description);
}
/** Cost price (سعر التكلفة), or null when not recorded. */
export function productCost(description: string | null | undefined): number | null {
  const raw = description?.match(COST_MARKER)?.[1];
  if (raw === undefined) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
/** Per-product tax percent override, or null = use the org taxPercent. */
export function productTaxPercent(description: string | null | undefined): number | null {
  const raw = description?.match(PTAX_MARKER)?.[1];
  if (raw === undefined) return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
}
/** cost/tax null removes that marker; undefined keeps the existing one. */
export function withCostTaxMarkers(
  description: string,
  cost: number | null | undefined,
  taxPercent: number | null | undefined
): string {
  const keepCost = cost === undefined ? productCost(description) : cost;
  const keepTax = taxPercent === undefined ? productTaxPercent(description) : taxPercent;
  let clean = (description ?? '').replace(COST_MARKER, '').replace(PTAX_MARKER, '').trim();
  if (keepCost !== null && Number.isFinite(keepCost) && keepCost >= 0) {
    clean = clean ? `${clean} [cost:${Math.round(keepCost * 100) / 100}]` : `[cost:${Math.round(keepCost * 100) / 100}]`;
  }
  if (keepTax !== null && Number.isFinite(keepTax) && keepTax >= 0 && keepTax <= 100) {
    clean = clean ? `${clean} [ptax:${Math.round(keepTax * 100) / 100}]` : `[ptax:${Math.round(keepTax * 100) / 100}]`;
  }
  return clean;
}
export function isOutOfStock(description: string | null | undefined): boolean {
  const stock = productStock(description);
  return stock !== null && stock <= 0;
}

const fmtQty = (n: number) => String(Math.round(Math.max(0, n) * 1000) / 1000);

export function withUnitMarker(description: string, unit: string): string {
  const clean = (description ?? '').replace(UNIT_MARKER, '').trim();
  if (!UNIT_IDS.has(unit as SaleUnit)) return clean;
  return clean ? `${clean} [unit:${unit}]` : `[unit:${unit}]`;
}
/** stock null removes tracking; low null keeps/removes threshold. */
export function withStockMarkers(
  description: string,
  stock: number | null,
  low?: number | null
): string {
  let clean = (description ?? '').replace(STOCK_MARKER, '').replace(LOW_MARKER, '').trim();
  if (stock === null || !Number.isFinite(stock)) return clean;
  clean = clean ? `${clean} [stock:${fmtQty(stock)}]` : `[stock:${fmtQty(stock)}]`;
  if (low !== null && low !== undefined && Number.isFinite(low) && low >= 0) {
    clean = `${clean} [low:${fmtQty(low)}]`;
  }
  return clean;
}
/** Description with unit/stock markers removed (display/search). */
export function stripGroceryMarkers(description: string | null | undefined): string {
  return (description ?? '')
    .replace(UNIT_MARKER, '')
    .replace(STOCK_MARKER, '')
    .replace(LOW_MARKER, '')
    .replace(COST_MARKER, '')
    .replace(PTAX_MARKER, '')
    .trim();
}
/** New description after selling/returning qty; untracked stays so. */
export function adjustStockDescription(
  description: string,
  delta: number
): { description: string; stock: number | null; changed: boolean } {
  const stock = productStock(description);
  if (stock === null) return { description, stock: null, changed: false };
  const next = Math.max(0, Math.round((stock + delta) * 1000) / 1000);
  return {
    description: withStockMarkers(description, next, productLowThreshold(description)),
    stock: next,
    changed: next !== stock,
  };
}

/* ---------------- Arabic smart search ---------------- */

/** Normalize Arabic for search: hamza/taa-marbuta/alef-maqsura forms,
 * diacritics and tatweel removed, Arabic-Indic digits folded. */
export function normalizeArabicSearch(text: string): string {
  return (text ?? '')
    .toLowerCase()
    .replace(/[ً-ٰٟ]/g, '')
    .replace(/ـ/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\s+/g, ' ')
    .trim();
}

function editDistance(a: string, b: string, cap: number): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)
      );
      best = Math.min(best, cur[j]);
    }
    if (best > cap) return cap + 1;
    prev = cur;
  }
  return prev[b.length];
}

/**
 * Smart match: every query token must match a haystack token exactly,
 * by prefix, as substring, or within a small edit distance (typo
 * tolerant). Barcode exact/prefix always matches.
 */
export function smartSearchMatch(query: string, haystack: string, barcode = ''): boolean {
  const q = normalizeArabicSearch(query);
  if (!q) return true;
  const code = barcode.trim().toLowerCase();
  if (code && code.includes(q.replace(/\s/g, ''))) return true;
  const hay = normalizeArabicSearch(haystack);
  if (hay.includes(q)) return true;
  const hayTokens = hay.split(' ').filter(Boolean);
  return q.split(' ').filter(Boolean).every((token) => {
    if (hayTokens.some((h) => h === token || h.startsWith(token) || h.includes(token))) return true;
    const cap = token.length <= 3 ? 1 : 2;
    return hayTokens.some((h) => editDistance(token, h, cap) <= cap);
  });
}

/** Autocomplete suggestions: product names matching the typed prefix. */
export function searchSuggestions(query: string, names: string[], limit = 6): string[] {
  const q = normalizeArabicSearch(query);
  if (q.length < 2) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const name of names) {
    const norm = normalizeArabicSearch(name);
    if (seen.has(norm)) continue;
    if (norm.startsWith(q) || norm.split(' ').some((w) => w.startsWith(q)) || smartSearchMatch(q, name)) {
      seen.add(norm);
      out.push(name);
      if (out.length >= limit) break;
    }
  }
  return out;
}

/* ---------------- Bulk import (Excel/CSV) ---------------- */

export interface ImportRow {
  name: string;
  barcode: string;
  price: number;
  quantity: number | null;
  category: string;
  unit: SaleUnit | '';
  description: string;
  error: string;
}

const HEADER_ALIASES: Record<string, string[]> = {
  name: ['name', 'product', 'product name', 'الاسم', 'اسم المنتج', 'المنتج', 'الصنف', 'اسم الصنف'],
  barcode: ['barcode', 'code', 'الباركود', 'باركود', 'الكود', 'رقم الباركود'],
  price: ['price', 'السعر', 'سعر', 'سعر البيع'],
  quantity: ['quantity', 'qty', 'stock', 'الكمية', 'كمية', 'المخزون', 'العدد'],
  category: ['category', 'التصنيف', 'تصنيف', 'القسم', 'الفئة'],
  unit: ['unit', 'الوحدة', 'وحدة', 'وحدة البيع'],
  description: ['description', 'desc', 'الوصف', 'وصف'],
};

function headerField(cell: string): string {
  const norm = normalizeArabicSearch(cell);
  for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
    if (aliases.some((a) => normalizeArabicSearch(a) === norm)) return field;
  }
  return '';
}

function parseNumber(cell: string): number {
  const cleaned = normalizeArabicSearch(cell).replace(/[^0-9.]/g, '');
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : NaN;
}

function parseUnit(cell: string): SaleUnit | '' {
  const norm = normalizeArabicSearch(cell);
  const found = SALE_UNITS.find(
    (u) => normalizeArabicSearch(u.ar) === norm || u.id === norm || normalizeArabicSearch(u.en) === norm
  );
  return found?.id ?? '';
}

/** Rows of cells -> validated import rows (header row auto-detected). */
export function rowsToImport(cells: string[][]): ImportRow[] {
  const nonEmpty = cells.filter((r) => r.some((c) => String(c ?? '').trim() !== ''));
  if (nonEmpty.length === 0) return [];
  let fields = nonEmpty[0].map(headerField);
  let start = 1;
  if (!fields.includes('name')) {
    // No recognizable header: assume template column order.
    fields = ['name', 'barcode', 'price', 'quantity', 'category', 'unit', 'description'];
    start = 0;
  }
  const idx = (f: string) => fields.indexOf(f);
  const out: ImportRow[] = [];
  for (const row of nonEmpty.slice(start)) {
    const get = (f: string) => (idx(f) >= 0 ? String(row[idx(f)] ?? '').trim() : '');
    const name = get('name').slice(0, 160);
    const price = parseNumber(get('price'));
    const qtyRaw = get('quantity');
    const quantity = qtyRaw === '' ? null : parseNumber(qtyRaw);
    let error = '';
    if (!name) error = 'الاسم فارغ';
    else if (!Number.isFinite(price) || price < 0) error = 'السعر غير صحيح';
    else if (quantity !== null && (!Number.isFinite(quantity) || quantity < 0)) error = 'الكمية غير صحيحة';
    out.push({
      name,
      barcode: get('barcode').replace(/[^0-9A-Za-z-]/g, '').slice(0, 32),
      price: Number.isFinite(price) ? Math.round(price * 100) / 100 : 0,
      quantity: quantity !== null && Number.isFinite(quantity) ? quantity : null,
      category: get('category').slice(0, 80),
      unit: parseUnit(get('unit')),
      description: get('description').slice(0, 600),
      error,
    });
  }
  return out;
}

/** CSV/TSV text (Excel «Save as CSV» included) -> cells. Handles
 * quoted fields, commas/semicolons/tabs, BOM and CRLF. */
export function parseDelimitedText(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const firstLine = src.split(/\r?\n/, 1)[0] ?? '';
  const delimiter = ['\t', ';', ','].sort(
    (a, b) => firstLine.split(b).length - firstLine.split(a).length
  )[0];
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === delimiter) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      rows.push(row); row = [];
    } else cell += ch;
  }
  row.push(cell);
  rows.push(row);
  return rows;
}

export const IMPORT_TEMPLATE_CSV =
  '﻿الاسم,الباركود,السعر,الكمية,التصنيف,الوحدة,الوصف\r\n' +
  'حليب طازج 1 لتر,6281000012345,7.50,48,ألبان وأجبان,حبة,حليب كامل الدسم\r\n' +
  'طماطم,6281000098765,4.00,30,خضار وفواكه,كيلو,\r\n';

/* Minimal .xlsx reader (zip + sheet XML) so Excel files import
 * directly with no extra dependency. Supports stored/deflated
 * entries, shared strings and inline strings — what Excel and
 * Google Sheets produce for a plain product sheet. */
async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(
    new DecompressionStream('deflate-raw')
  );
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function unzipEntries(buffer: ArrayBuffer): Map<string, { method: number; data: Uint8Array }> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0 && i >= bytes.length - 66000; i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new Error('الملف ليس Excel صحيحاً؛ احفظه بصيغة xlsx أو CSV وحاول مجدداً.');
  const count = view.getUint16(eocd + 10, true);
  let offset = view.getUint32(eocd + 16, true);
  const decoder = new TextDecoder();
  const entries = new Map<string, { method: number; data: Uint8Array }>();
  for (let n = 0; n < count; n++) {
    if (view.getUint32(offset, true) !== 0x02014b50) break;
    const method = view.getUint16(offset + 10, true);
    const size = view.getUint32(offset + 20, true);
    const nameLen = view.getUint16(offset + 28, true);
    const extraLen = view.getUint16(offset + 30, true);
    const commentLen = view.getUint16(offset + 32, true);
    const localOffset = view.getUint32(offset + 42, true);
    const name = decoder.decode(bytes.subarray(offset + 46, offset + 46 + nameLen));
    const localNameLen = view.getUint16(localOffset + 26, true);
    const localExtraLen = view.getUint16(localOffset + 28, true);
    const dataStart = localOffset + 30 + localNameLen + localExtraLen;
    entries.set(name, { method, data: bytes.subarray(dataStart, dataStart + size) });
    offset += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

const xmlUnescape = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'").replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, '&');

export async function parseXlsx(buffer: ArrayBuffer): Promise<string[][]> {
  const entries = unzipEntries(buffer);
  const readText = async (name: string): Promise<string> => {
    const entry = entries.get(name);
    if (!entry) return '';
    const raw = entry.method === 8 ? await inflateRaw(entry.data) : entry.data;
    return new TextDecoder().decode(raw);
  };
  const sharedXml = await readText('xl/sharedStrings.xml');
  const shared: string[] = [];
  for (const m of sharedXml.matchAll(/<si>([\s\S]*?)<\/si>/g)) {
    shared.push([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => xmlUnescape(t[1])).join(''));
  }
  const sheetName =
    [...entries.keys()].find((k) => /^xl\/worksheets\/sheet1\.xml$/.test(k)) ??
    [...entries.keys()].find((k) => /^xl\/worksheets\/.+\.xml$/.test(k)) ?? '';
  const sheetXml = await readText(sheetName);
  if (!sheetXml) throw new Error('لم أجد ورقة بيانات في ملف Excel.');
  const colIndex = (ref: string) => {
    let n = 0;
    for (const ch of ref.replace(/[^A-Z]/gi, '').toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
    return n - 1;
  };
  const rows: string[][] = [];
  for (const rowMatch of sheetXml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const row: string[] = [];
    for (const cellMatch of rowMatch[1].matchAll(/<c\s+([^>]*)>([\s\S]*?)<\/c>|<c\s+([^>]*)\/>/g)) {
      const attrs = cellMatch[1] ?? cellMatch[3] ?? '';
      const inner = cellMatch[2] ?? '';
      const ref = /r="([A-Z]+\d+)"/i.exec(attrs)?.[1] ?? '';
      const type = /t="([a-z]+)"/i.exec(attrs)?.[1] ?? '';
      let value = '';
      if (type === 's') {
        const v = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? '';
        value = shared[Number(v)] ?? '';
      } else if (type === 'inlineStr') {
        value = [...inner.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => xmlUnescape(t[1])).join('');
      } else {
        value = xmlUnescape(/<v>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? '');
      }
      const at = ref ? colIndex(ref) : row.length;
      while (row.length <= at) row.push('');
      row[at] = value;
    }
    rows.push(row);
  }
  return rows;
}

/* ---------------- Delivery areas ---------------- */

export interface DeliveryArea {
  name: string;
  minOrder: number;
  fee: number;
  /** '' = every branch. */
  branchId: string;
}

export function areasForBranch(areas: DeliveryArea[], branchId: string): DeliveryArea[] {
  return areas.filter((a) => !a.branchId || a.branchId === branchId);
}
/** Arabic error or '' — min-order check for the chosen area. */
export function deliveryAreaError(area: DeliveryArea | null, subtotal: number): string {
  if (!area) return '';
  if (subtotal < area.minOrder) {
    return `الحد الأدنى للطلب في حي ${area.name} هو ${area.minOrder} ر.س؛ أضف منتجات بقيمة ${(area.minOrder - subtotal).toFixed(2)} ر.س.`;
  }
  return '';
}

/* ---------------- POS (every activity) ---------------- */

export interface PosTerms {
  titleAr: string;
  sellAr: string;
  itemAr: string;
  customerAr: string;
  hintAr: string;
}

/** Cashier wording per activity — a hospital bills a visit, a
 * restaurant sells a meal, a grocery sells items. */
export function posTerms(profileId: BusinessTypeId): PosTerms {
  switch (profileId) {
    case 'hospital':
      return {
        titleAr: 'استقبال وفوترة',
        sellAr: 'إصدار فاتورة',
        itemAr: 'خدمة / كشف',
        customerAr: 'المريض',
        hintAr: 'فوترة كشف أو خدمة عند الاستقبال؛ الحجز والمواعيد من قسم الطلبات.',
      };
    case 'restaurant':
    case 'buffet':
      return {
        titleAr: 'كاشير المطعم',
        sellAr: 'إتمام البيع',
        itemAr: 'وجبة',
        customerAr: 'الزبون',
        hintAr: 'بيع مباشر عند الكاشير؛ ينقص المخزون المتتبع ويظهر في الطلبات والتقارير.',
      };
    case 'bakery':
      return {
        titleAr: 'كاشير المخبز',
        sellAr: 'إتمام البيع',
        itemAr: 'صنف',
        customerAr: 'الزبون',
        hintAr: 'بيع مباشر عند الكاشير؛ ينقص المخزون المتتبع ويظهر في الطلبات والتقارير.',
      };
    case 'pharmacy':
      return {
        titleAr: 'كاشير الصيدلية',
        sellAr: 'إتمام البيع',
        itemAr: 'منتج',
        customerAr: 'المراجع',
        hintAr: 'بيع بالباركود؛ ينقص المخزون فوراً حتى لا يُباع النافد أونلاين.',
      };
    case 'grocery':
      return {
        titleAr: 'كاشير البقالة',
        sellAr: 'إتمام البيع',
        itemAr: 'منتج',
        customerAr: 'الزبون',
        hintAr: 'بيع سريع بالباركود؛ ينقص المخزون فوراً ويظهر في المتجر الإلكتروني.',
      };
    default:
      return {
        titleAr: 'الكاشير POS',
        sellAr: 'إتمام البيع',
        itemAr: 'منتج',
        customerAr: 'العميل',
        hintAr: 'بيع مباشر عند الكاشير؛ ينقص المخزون المتتبع ويظهر في الطلبات والتقارير.',
      };
  }
}

export type PosPayment = 'cash' | 'card' | 'mixed' | 'credit';
/** How the customer takes a POS sale (محمد 2026-12-29, POS phase 1).
 * The stored order stays fulfillmentType 'pickup' (published rules +
 * lifecycle walk); the real type rides in the marker and is what the
 * receipt and the orders list show. */
export type PosOrderType = 'dinein' | 'takeaway' | 'delivery' | 'counter';
export interface PosMarker {
  payment: PosPayment;
  cashier: string;
  shiftId: string;
  kind: 'sale' | 'return';
  ofOrder: string;
  /** Phase-1 extras; absent on legacy markers. */
  orderType?: PosOrderType;
  /** Table number for dine-in, free text capped short. */
  tableNo?: string;
  /** Tax percent applied at the cashier (org taxPercent). */
  taxPercent?: number;
  /** Tax amount inside grandTotal (folded into the order lines). */
  taxAmount?: number;
  /** Mixed payment split; cashAmount + cardAmount = grandTotal. */
  cashAmount?: number;
  cardAmount?: number;
  /** Sum of per-item discounts inside discountTotal. */
  itemDiscountTotal?: number;
  /** Credit (آجل) due date YYYY-MM-DD; absent = no agreed date. */
  dueDate?: string;
  /** Phase-3 extras; absent on legacy markers. */
  pointsEarned?: number;
  pointsRedeemed?: number;
  couponId?: string;
  couponDiscount?: number;
  /** A line price was manually edited at the cashier (PIN-gated). */
  priceEdited?: boolean;
}

/** Rules cap order notes at 500 chars (isValidOrderCreate). */
export const ORDER_NOTES_MAX = 500;

/**
 * POS marker in order notes: [pos:cash|shift|sale] etc. The whole
 * note is ALWAYS capped at the rules limit — marker first, so it
 * stays parseable — whatever the cashier name, shift id, or extra
 * text length. Previously only the extra-text branch was sliced,
 * so a long cashier name alone could push notes past 500 and every
 * sale was denied at order creation (محمد 2026-12-29; his 84-char
 * note itself was under the limit, which is how the remaining
 * length caps were audited).
 */
const markerNum = (v: number | undefined): string =>
  typeof v === 'number' && Number.isFinite(v) && v > 0
    ? String(Math.round(v * 100) / 100)
    : '';

export function posNotes(marker: PosMarker, extra = ''): string {
  const segment = (v: string, max: number) =>
    (v ?? '').replace(/[|\]]/g, '').trim().slice(0, max) || 'no-shift';
  // Phase-1 extras as key=value pairs in a 5th segment; the first
  // four segments keep the legacy shape so older bundles still parse
  // payment/shift/kind (mixed reads as no marker there, never wrong).
  const extras = [
    marker.orderType ? `t=${marker.orderType}` : '',
    marker.tableNo?.trim() ? `tb=${marker.tableNo.replace(/[|;\]]/g, '').trim().slice(0, 12)}` : '',
    markerNum(marker.taxPercent) ? `tx=${markerNum(marker.taxPercent)}` : '',
    markerNum(marker.taxAmount) ? `txa=${markerNum(marker.taxAmount)}` : '',
    markerNum(marker.cashAmount) ? `pc=${markerNum(marker.cashAmount)}` : '',
    markerNum(marker.cardAmount) ? `pk=${markerNum(marker.cardAmount)}` : '',
    markerNum(marker.itemDiscountTotal) ? `id=${markerNum(marker.itemDiscountTotal)}` : '',
    marker.dueDate && /^\d{4}-\d{2}-\d{2}$/.test(marker.dueDate) ? `due=${marker.dueDate}` : '',
    marker.pointsEarned ? `lp=${Math.floor(marker.pointsEarned)}` : '',
    marker.pointsRedeemed ? `lr=${Math.floor(marker.pointsRedeemed)}` : '',
    marker.couponId ? `cp=${marker.couponId.replace(/[|;\]]/g, '').slice(0, 64)}` : '',
    markerNum(marker.couponDiscount) ? `cd=${markerNum(marker.couponDiscount)}` : '',
    marker.priceEdited ? 'pe=1' : '',
  ].filter(Boolean).join(';');
  const tailSegments = [
    marker.ofOrder ? segment(marker.ofOrder, 64) : '',
    extras,
  ].filter(Boolean);
  const head =
    `[pos:${marker.payment}|${segment(marker.shiftId, 64)}|${marker.kind}` +
    `${tailSegments.length ? `|${tailSegments.join('|')}` : ''}]` +
    ` كاشير موقعي الإلكتروني — ${(marker.cashier ?? '').replace(/—/g, '-').trim().slice(0, 80)}`;
  const tail = extra.trim() ? ` — ${extra.trim()}` : '';
  return `${head}${tail}`.slice(0, ORDER_NOTES_MAX);
}
export function parsePosMarker(notes: string | null | undefined): PosMarker | null {
  const m = /\[pos:(cash|card|mixed|credit)\|([^|\]]+)\|(sale|return)(?:\|([^|\]]*))?(?:\|([^\]]*))?\]/.exec(notes ?? '');
  if (!m) return null;
  const cashier = /كاشير (?:موقعي الإلكتروني|مِتجار) — ([^—]+)/.exec(notes ?? '')?.[1]?.trim() ?? '';
  // Segments after kind: an ofOrder id (no '=') and/or the extras
  // key=value segment, in either presence combination.
  const segments = [m[4] ?? '', m[5] ?? ''].filter(Boolean);
  const extrasSegment = segments.find((s) => s.includes('=')) ?? '';
  const marker: PosMarker = {
    payment: m[1] as PosPayment,
    shiftId: m[2],
    kind: m[3] as 'sale' | 'return',
    ofOrder: segments.find((s) => !s.includes('=')) ?? '',
    cashier,
  };
  for (const pair of extrasSegment.split(';')) {
    const eq = pair.indexOf('=');
    if (eq < 0) continue;
    const key = pair.slice(0, eq);
    const value = pair.slice(eq + 1);
    const num = Number(value);
    if (key === 't' && ['dinein', 'takeaway', 'delivery', 'counter'].includes(value)) {
      marker.orderType = value as PosOrderType;
    } else if (key === 'tb' && value) marker.tableNo = value.slice(0, 12);
    else if (key === 'tx' && Number.isFinite(num) && num > 0) marker.taxPercent = num;
    else if (key === 'txa' && Number.isFinite(num) && num > 0) marker.taxAmount = num;
    else if (key === 'pc' && Number.isFinite(num) && num > 0) marker.cashAmount = num;
    else if (key === 'pk' && Number.isFinite(num) && num > 0) marker.cardAmount = num;
    else if (key === 'id' && Number.isFinite(num) && num > 0) marker.itemDiscountTotal = num;
    else if (key === 'due' && /^\d{4}-\d{2}-\d{2}$/.test(value)) marker.dueDate = value;
    else if (key === 'lp' && Number.isFinite(num) && num > 0) marker.pointsEarned = Math.floor(num);
    else if (key === 'lr' && Number.isFinite(num) && num > 0) marker.pointsRedeemed = Math.floor(num);
    else if (key === 'cp' && value) marker.couponId = value.slice(0, 64);
    else if (key === 'cd' && Number.isFinite(num) && num > 0) marker.couponDiscount = num;
    else if (key === 'pe' && value === '1') marker.priceEdited = true;
  }
  return marker;
}
export function isPosOrder(notes: string | null | undefined): boolean {
  return parsePosMarker(notes) !== null;
}

/**
 * Honest payment label for a POS order, from its marker. The stored
 * order shape must stay unpaid_cod/cash_on_delivery (published rules
 * require it at create), but a cashier sale IS paid — displaying
 * «الدفع عند الاستلام (غير مدفوع)» for it is false (محمد
 * 2026-12-29, order MJ-4EQGSTXE). Display only; never trusted for
 * authorization, which the rules read from users/{uid}.
 */
export function posPaymentLabel(
  notes: string | null | undefined
): { ar: string; en: string } | null {
  const marker = parsePosMarker(notes);
  if (!marker) return null;
  if (marker.kind === 'return') {
    return marker.payment === 'card'
      ? { ar: 'مرتجع كاشير — استرجاع بطاقة', en: 'POS return — card refund' }
      : { ar: 'مرتجع كاشير — استرجاع نقدي', en: 'POS return — cash refund' };
  }
  if (marker.payment === 'credit') {
    return {
      ar: marker.dueDate ? `آجل — غير مدفوع بعد (يستحق ${marker.dueDate})` : 'آجل — غير مدفوع بعد',
      en: marker.dueDate ? `Credit — unpaid yet (due ${marker.dueDate})` : 'Credit — unpaid yet',
    };
  }
  if (marker.payment === 'mixed') {
    const cash = marker.cashAmount ?? 0;
    const card = marker.cardAmount ?? 0;
    return {
      ar: `دفع مختلط عند الكاشير — نقدي ${cash.toFixed(2)} + شبكة ${card.toFixed(2)} ر.س`,
      en: `Mixed POS payment — cash ${cash.toFixed(2)} + card ${card.toFixed(2)} SAR`,
    };
  }
  return marker.payment === 'card'
    ? { ar: 'بطاقة يدوية مدفوعة عند الكاشير', en: 'Manual card paid at POS' }
    : { ar: 'نقدي مدفوع عند الكاشير', en: 'Cash paid at POS' };
}

/** Arabic/English label for a POS order type (+ table when dine-in). */
export function posOrderTypeLabel(
  notes: string | null | undefined
): { ar: string; en: string } | null {
  const marker = parsePosMarker(notes);
  if (!marker?.orderType) return null;
  switch (marker.orderType) {
    case 'dinein':
      return {
        ar: marker.tableNo ? `محلي — طاولة ${marker.tableNo}` : 'محلي',
        en: marker.tableNo ? `Dine-in — table ${marker.tableNo}` : 'Dine-in',
      };
    case 'takeaway':
      return { ar: 'سفري', en: 'Takeaway' };
    case 'delivery':
      return { ar: 'توصيل (من الكاشير)', en: 'Delivery (from POS)' };
    case 'counter':
      return { ar: 'استلام من المحل', en: 'Counter pickup' };
  }
}

/**
 * Credit settlement note written into the order timeline when a
 * credit (آجل) invoice is paid later: `سداد آجل: نقدي|shiftId`.
 * The order update rules allow only status/timeline/updatedAt, so
 * the settlement method + shift ride in the timeline note.
 */
export function creditSettlementNote(payment: 'cash' | 'card', shiftId: string): string {
  return `سداد آجل: ${payment === 'card' ? 'شبكة' : 'نقدي'}|${(shiftId || 'no-shift').slice(0, 64)}`;
}
export function parseCreditSettlement(
  timeline: Array<{ status: string; note: string }> | null | undefined
): { payment: 'cash' | 'card'; shiftId: string } | null {
  for (const entry of [...(timeline ?? [])].reverse()) {
    const m = /سداد آجل: (نقدي|شبكة)\|([^\s|]+)/.exec(entry.note ?? '');
    if (m) return { payment: m[1] === 'شبكة' ? 'card' : 'cash', shiftId: m[2] };
  }
  return null;
}
/** A credit invoice still waiting for payment (not settled/cancelled). */
export function isCreditPending(order: { notes: string; status: string }): boolean {
  const marker = parsePosMarker(order.notes);
  return marker?.kind === 'sale' && marker.payment === 'credit' &&
    order.status !== 'completed' && order.status !== 'cancelled';
}

/** Totals for a shift/drawer from POS orders of that shift. Credit
 * sales enter cash/card only when settled (in the settling shift);
 * cash refunds leave the drawer. */
export function shiftTotals(
  orders: Array<{ notes: string; grandTotal: number; status: string; timeline?: Array<{ status: string; note: string }> }>,
  shiftId: string
): { sales: number; cash: number; card: number; returns: number; cashReturns: number; cardReturns: number; creditPending: number; count: number } {
  let sales = 0, cash = 0, card = 0, returns = 0, cashReturns = 0, cardReturns = 0, creditPending = 0, count = 0;
  for (const order of orders) {
    const marker = parsePosMarker(order.notes);
    if (!marker) continue;
    // A credit invoice settled in THIS shift counts here even when
    // it was sold in an earlier shift.
    if (marker.kind === 'sale' && marker.payment === 'credit' && order.status === 'completed') {
      const settled = parseCreditSettlement(order.timeline);
      if (settled?.shiftId === shiftId) {
        sales += order.grandTotal;
        count++;
        if (settled.payment === 'cash') cash += order.grandTotal;
        else card += order.grandTotal;
      }
      continue;
    }
    if (marker.shiftId !== shiftId) continue;
    if (marker.kind === 'return') {
      if (order.status === 'cancelled') continue;
      returns += order.grandTotal;
      if (marker.payment === 'card') cardReturns += order.grandTotal;
      else cashReturns += order.grandTotal;
      continue;
    }
    if (order.status === 'cancelled') continue;
    if (marker.payment === 'credit') { creditPending += order.grandTotal; continue; }
    sales += order.grandTotal;
    count++;
    if (marker.payment === 'mixed') {
      // Drawer truth: only the cash part is expected in the drawer.
      cash += marker.cashAmount ?? 0;
      card += marker.cardAmount ?? Math.max(0, order.grandTotal - (marker.cashAmount ?? 0));
    } else if (marker.payment === 'cash') cash += order.grandTotal;
    else card += order.grandTotal;
  }
  const round = (n: number) => Math.round(n * 100) / 100;
  return {
    sales: round(sales), cash: round(cash), card: round(card),
    returns: round(returns), cashReturns: round(cashReturns),
    cardReturns: round(cardReturns), creditPending: round(creditPending), count,
  };
}

/** Change due for a cash sale; null when tendered is short. */
export function changeDue(total: number, tendered: number): number | null {
  if (!Number.isFinite(tendered) || tendered < total) return null;
  return Math.round((tendered - total) * 100) / 100;
}
