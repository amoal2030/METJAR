/**
 * POS cashier phase 1 (محمد 2026-12-29): category/image grid data,
 * per-item discount, real tax from org taxPercent, order type by
 * activity, held invoices on this device, mixed cash+card payment,
 * and optional auto-print. Pure helpers here so they are unit
 * tested; the screen lives in PosSection.tsx. No Firestore rules
 * change: tax/discounts fold into order lines (pricingEngine) and
 * type/table/payment-split ride in the POS marker (groceryPos).
 */
import QRCode from 'qrcode';
import type { BusinessTypeId } from './businessTypes';
import {
  parsePosMarker, posOrderTypeLabel, posPaymentLabel,
  type PosOrderType,
} from './groceryPos';
import type { Order } from '../types/metjar';
import type { InvoicePaperSize, PosSettings } from './posPhase3';

const round2 = (n: number): number => Math.round(n * 100) / 100;

/* ---------------- Order type by activity ---------------- */

export interface PosOrderTypeOption {
  id: PosOrderType;
  ar: string;
  en: string;
  /** Dine-in asks for a table number. */
  needsTable: boolean;
}

const DINEIN: PosOrderTypeOption = { id: 'dinein', ar: 'محلي', en: 'Dine-in', needsTable: true };
const TAKEAWAY: PosOrderTypeOption = { id: 'takeaway', ar: 'سفري', en: 'Takeaway', needsTable: false };
const DELIVERY: PosOrderTypeOption = { id: 'delivery', ar: 'توصيل', en: 'Delivery', needsTable: false };
const COUNTER: PosOrderTypeOption = { id: 'counter', ar: 'استلام من المحل', en: 'Counter pickup', needsTable: false };

/** Order types a cashier of this activity actually takes. */
export function posOrderTypeOptions(profileId: BusinessTypeId): PosOrderTypeOption[] {
  switch (profileId) {
    case 'restaurant':
    case 'buffet':
      return [DINEIN, TAKEAWAY, DELIVERY];
    case 'bakery':
      return [TAKEAWAY, DINEIN, DELIVERY];
    case 'hospital':
      return [COUNTER];
    default:
      // grocery / pharmacy / general store
      return [COUNTER, DELIVERY];
  }
}

/* ---------------- Cart totals (mirror pricingEngine) ---------------- */

export interface PosCartLineTotalsInput {
  /** Unit price before offers (base/branch + chosen extras). */
  unitPrice: number;
  /** Unit price after the winning offer (engine discountedPrice). */
  discountedUnitPrice: number;
  qty: number;
  /** Cashier discount on this line alone (whole line, SAR). */
  itemDiscount: number;
  /** This line's tax percent (product override or org); absent = org. */
  taxPercent?: number;
}

export interface PosCartTotals {
  /** Before offers/discounts/tax. */
  subtotal: number;
  offerDiscount: number;
  itemDiscountTotal: number;
  orderDiscount: number;
  /** subtotal - all discounts, before tax. */
  netBeforeTax: number;
  taxPercent: number;
  taxAmount: number;
  grandTotal: number;
}

/**
 * Display totals that mirror verifyAndBuildOrderPricing exactly for
 * a POS sale: offers, then per-item discounts (capped per line),
 * then the whole-invoice discount (capped at the remaining net),
 * then tax on the discounted net. The amount the cashier collects
 * is the amount the created order carries.
 */
export function posCartTotals(params: {
  lines: PosCartLineTotalsInput[];
  orderDiscount: number;
  taxPercent: number;
}): PosCartTotals {
  let subtotal = 0;
  let offerDiscount = 0;
  let itemDiscountTotal = 0;
  let net = 0;
  for (const line of params.lines) {
    const qty = Math.max(0, Math.floor(line.qty));
    const gross = round2(Math.max(0, line.unitPrice) * qty);
    const afterOffer = round2(Math.max(0, line.discountedUnitPrice) * qty);
    const itemDiscount = Math.min(
      afterOffer,
      Math.max(0, Number.isFinite(line.itemDiscount) ? round2(line.itemDiscount) : 0)
    );
    subtotal = round2(subtotal + gross);
    offerDiscount = round2(offerDiscount + Math.max(0, gross - afterOffer));
    itemDiscountTotal = round2(itemDiscountTotal + itemDiscount);
    net = round2(net + afterOffer - itemDiscount);
  }
  const orderDiscount = Math.min(
    net,
    Math.max(0, Number.isFinite(params.orderDiscount) ? round2(params.orderDiscount) : 0)
  );
  const netBeforeTax = round2(net - orderDiscount);
  const taxPercent = Math.min(100, Math.max(0,
    Number.isFinite(params.taxPercent) ? params.taxPercent : 0));
  // Mirror the engine: the whole-invoice discount is distributed
  // proportionally, then each line is taxed at its own rate
  // (per-product percent wins over the org percent).
  let taxAmount = 0;
  {
    let remaining = orderDiscount;
    const lineNets: number[] = [];
    for (const line of params.lines) {
      const qty = Math.max(0, Math.floor(line.qty));
      const afterOffer = round2(Math.max(0, line.discountedUnitPrice) * qty);
      const itemDiscount = Math.min(
        afterOffer,
        Math.max(0, Number.isFinite(line.itemDiscount) ? round2(line.itemDiscount) : 0)
      );
      lineNets.push(round2(afterOffer - itemDiscount));
    }
    params.lines.forEach((line, index) => {
      const share = Math.min(lineNets[index], index === params.lines.length - 1
        ? remaining
        : round2(Math.min(remaining, net > 0 ? (orderDiscount * lineNets[index]) / net : 0)));
      remaining = round2(remaining - share);
      const lineNet = round2(lineNets[index] - share);
      const rate = Math.min(100, Math.max(0,
        typeof line.taxPercent === 'number' && Number.isFinite(line.taxPercent)
          ? line.taxPercent
          : taxPercent));
      // POS display only: a product percent applies even when the
      // org percent is 0 (engine: website orders pass no taxPercent).
      if (rate > 0 && lineNet > 0) {
        taxAmount = round2(taxAmount + round2((lineNet * rate) / 100));
      }
    });
  }
  return {
    subtotal,
    offerDiscount,
    itemDiscountTotal,
    orderDiscount,
    netBeforeTax,
    taxPercent,
    taxAmount,
    grandTotal: round2(netBeforeTax + taxAmount),
  };
}

/* ---------------- Mixed payment ---------------- */

/** Arabic error or '' — mixed cash+card must cover the total exactly. */
export function mixedPaymentError(
  grandTotal: number,
  cashAmount: number,
  cardAmount: number
): string {
  if (!Number.isFinite(cashAmount) || !Number.isFinite(cardAmount) ||
      cashAmount <= 0 || cardAmount <= 0) {
    return 'اكتب مبلغ الكاش ومبلغ الشبكة، وكلاهما أكبر من صفر.';
  }
  const sum = round2(cashAmount + cardAmount);
  if (Math.abs(sum - round2(grandTotal)) > 0.01) {
    return `مجموع الكاش والشبكة ${sum.toFixed(2)} لا يساوي الإجمالي ${round2(grandTotal).toFixed(2)} ر.س.`;
  }
  return '';
}

/* ---------------- Held invoices (this device) ---------------- */

export interface HeldInvoice<Line> {
  id: string;
  heldAt: string;
  branchId: string;
  cart: Line[];
  discount: string;
  orderType: PosOrderType;
  tableNo: string;
  customerName: string;
  customerPhone: string;
  /** Display total when held, for the list. */
  grandTotal: number;
}

export const heldInvoicesKey = (orgId: string): string =>
  `metjar-pos-held-${orgId}`;

export function parseHeldInvoices<Line>(raw: string | null): Array<HeldInvoice<Line>> {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (h): h is HeldInvoice<Line> =>
        Boolean(h) && typeof h === 'object' &&
        typeof (h as HeldInvoice<Line>).id === 'string' &&
        Array.isArray((h as HeldInvoice<Line>).cart) &&
        (h as HeldInvoice<Line>).cart.length > 0
    ).slice(0, 30);
  } catch {
    return [];
  }
}

/* ---------------- Auto-print (this device) ---------------- */

export const autoPrintKey = (orgId: string): string =>
  `metjar-pos-autoprint-${orgId}`;
export const autoPrintedKey = (orgId: string): string =>
  `metjar-pos-autoprinted-${orgId}`;

export function parsePrintedIds(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === 'string').slice(-300)
      : [];
  } catch {
    return [];
  }
}

/**
 * Website orders to auto-print now: new, not a POS sale (those print
 * from the cashier sale itself), and never printed on this device
 * before. The caller baselines existing orders into the printed set
 * when the dashboard first opens / the toggle is switched on, so a
 * backlog never prints — only orders arriving while it is open.
 */
export function ordersToAutoPrint(
  orders: Array<Pick<Order, 'id' | 'orgId' | 'status' | 'notes' | 'createdAt'>>,
  orgId: string,
  printedIds: ReadonlySet<string>,
  nowMs: number = Date.now()
): string[] {
  return orders
    .filter((o) => {
      if (o.orgId !== orgId || o.status !== 'new' ||
          printedIds.has(o.id) || parsePosMarker(o.notes)) return false;
      // Recency guard (same idea as the sound alert): a stale
      // cache-then-server delivery must not print yesterday's orders.
      const created = new Date(o.createdAt).getTime();
      return Number.isFinite(created) &&
        nowMs - created <= 10 * 60 * 1000 && created - nowMs <= 5 * 60 * 1000;
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((o) => o.id);
}

/* ---------------- Receipt ---------------- */

/**
 * Receipt lines for any order (POS sale or website order), from the
 * order + its POS marker: type/table, items, discounts, tax inside
 * the total, delivery fee, grand total, payment split.
 */
export interface ReceiptOptions {
  /** Invoice-editor settings (phase 3); absent = legacy receipt. */
  settings?: PosSettings;
  storeName?: string;
}

export function orderReceiptLines(
  order: Order,
  money: (n: number) => string,
  options: ReceiptOptions = {}
): string[] {
  const marker = parsePosMarker(order.notes);
  const typeLabel = posOrderTypeLabel(order.notes);
  const settings = options.settings;
  const lines: string[] = [];
  if (settings?.vatNumber) lines.push(`الرقم الضريبي: ${settings.vatNumber}`);
  if (settings?.crNumber) lines.push(`السجل التجاري: ${settings.crNumber}`);
  lines.push(`رقم الفاتورة: ${order.orderNumber}`);
  if (typeLabel) lines.push(`نوع الطلب: ${typeLabel.ar}`);
  else if (order.fulfillmentType === 'delivery') {
    lines.push(`توصيل: ${order.customerAddress}`);
  }
  if (order.customerName) lines.push(`العميل: ${order.customerName}`);
  if (order.customerPhone) lines.push(`الجوال: ${order.customerPhone}`);
  lines.push('—');
  for (const item of order.items) {
    const selections = [
      ...item.selectedOptions.map((o) => `${o.groupName}: ${o.choiceLabel}`),
      ...item.selectedAddons.map((a) => `+ ${a.itemLabel}`),
    ];
    lines.push(
      `${item.productName} × ${item.quantity} — ${money(item.lineTotal)}` +
      (selections.length ? ` (${selections.join(' · ')})` : '')
    );
  }
  lines.push('—');
  const taxAmount = settings && !settings.showTax ? 0 : (marker?.taxAmount ?? 0);
  if (taxAmount > 0) {
    // Stored subtotal is tax-inclusive gross (tax folded in lines).
    lines.push(`المجموع قبل الضريبة: ${money(round2(order.subtotal - taxAmount))}`);
  } else {
    lines.push(`المجموع: ${money(order.subtotal)}`);
  }
  if (order.discountTotal > 0) {
    lines.push(`الخصم: -${money(order.discountTotal)}`);
    if ((marker?.itemDiscountTotal ?? 0) > 0) {
      lines.push(`منه خصم أصناف: -${money(marker!.itemDiscountTotal!)}`);
    }
  }
  if (taxAmount > 0) {
    lines.push(marker?.taxPercent
      ? `الضريبة (${marker.taxPercent}٪): ${money(taxAmount)}`
      : `الضريبة: ${money(taxAmount)}`);
  }
  if (order.deliveryFee > 0) {
    lines.push(`رسوم التوصيل: ${money(order.deliveryFee)}`);
  }
  if ((marker?.couponDiscount ?? 0) > 0) {
    lines.push(`منه خصم كوبون: -${money(marker!.couponDiscount!)}`);
  }
  lines.push(`الإجمالي: ${money(order.grandTotal)}`);
  if ((marker?.pointsRedeemed ?? 0) > 0) {
    lines.push(`نقاط مستبدلة: ${marker!.pointsRedeemed}`);
  }
  if ((marker?.pointsEarned ?? 0) > 0) {
    lines.push(`نقاط مكتسبة من هذه الفاتورة: ${marker!.pointsEarned}`);
  }
  const payment = posPaymentLabel(order.notes);
  lines.push(`الدفع: ${payment?.ar ?? (order.fulfillmentType === 'delivery' ? 'الدفع عند الاستلام' : 'الدفع عند الاستلام من الفرع')}`);
  lines.push(new Date(order.createdAt).toLocaleString('ar-SA'));
  if (settings?.returnPolicy) lines.push(`سياسة الاسترجاع: ${settings.returnPolicy}`);
  if (settings?.welcomeMessage) lines.push(settings.welcomeMessage);
  return lines;
}

const escHtml = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/**
 * Print a receipt through a hidden iframe (no popup window, so
 * auto-print on a new website order is not popup-blocked; the
 * browser still shows its print dialog unless the device uses
 * kiosk/silent printing). Returns false when printing is impossible.
 */
export interface PrintReceiptOptions {
  /** Thermal 58/80mm or A4 (invoice editor, phase 3). */
  size?: InvoicePaperSize;
  /** QR data URL printed under the lines (invoice verification). */
  qrDataUrl?: string;
  fontScale?: number;
}

export function printReceipt(
  title: string,
  lines: string[],
  footer: string,
  options: PrintReceiptOptions = {}
): boolean {
  if (typeof document === 'undefined') return false;
  const size = options.size ?? '80';
  const widthCss = size === 'a4' ? '190mm' : size === '58' ? '52mm' : '72mm';
  const baseFont = size === 'a4' ? 15 : size === '58' ? 12 : 13;
  const fontPx = Math.round(baseFont * (options.fontScale ?? 1));
  const pageCss = size === 'a4'
    ? '@page{size:A4;margin:12mm}'
    : `@page{size:${size}mm auto;margin:2mm}`;
  const qr = options.qrDataUrl && options.qrDataUrl.startsWith('data:image/')
    ? `<div style="text-align:center;margin-top:10px"><img src="${options.qrDataUrl}" alt="QR" style="width:${size === '58' ? 96 : 128}px;height:${size === '58' ? 96 : 128}px"></div>`
    : '';
  const html =
    `<!doctype html><html dir="rtl" lang="ar"><head><meta charset="utf-8">` +
    `<title>${escHtml(title)}</title><style>${pageCss}` +
    `body{font-family:system-ui,sans-serif;padding:8px;color:#171512;width:${widthCss};margin:0 auto}` +
    `h1{font-size:${fontPx + 4}px;text-align:center}table{width:100%;border-collapse:collapse;font-size:${fontPx}px}` +
    `td{padding:4px 0;border-bottom:1px dashed #ccc}` +
    `footer{text-align:center;color:#666;font-size:${Math.max(10, fontPx - 2)}px;margin-top:12px}` +
    `@media print{body{padding:0}}</style></head><body>` +
    `<h1>${escHtml(title)}</h1><table>` +
    lines.map((l) => `<tr><td>${escHtml(l)}</td></tr>`).join('') +
    `</table>${qr}<footer>${escHtml(footer)}</footer></body></html>`;
  const frame = document.createElement('iframe');
  frame.setAttribute('aria-hidden', 'true');
  frame.style.position = 'fixed';
  frame.style.insetInlineEnd = '0';
  frame.style.bottom = '0';
  frame.style.width = '0';
  frame.style.height = '0';
  frame.style.border = '0';
  frame.srcdoc = html;
  frame.onload = () => {
    try {
      frame.contentWindow?.focus();
      frame.contentWindow?.print();
    } catch { /* manual print button remains available */ }
    window.setTimeout(() => frame.remove(), 60_000);
  };
  document.body.appendChild(frame);
  return true;
}


/**
 * Print one order's invoice with the invoice-editor settings:
 * paper size, VAT/CR lines, tax toggle, welcome/return policy and
 * an optional QR carrying the invoice facts (store, number, total,
 * tax, VAT number, date) for verification. QR failure never blocks
 * printing the invoice itself.
 */
export async function printOrderReceipt(params: {
  order: Order;
  storeName: string;
  money: (n: number) => string;
  settings?: PosSettings;
  titlePrefix?: string;
}): Promise<boolean> {
  const { order, storeName, money, settings } = params;
  const lines = orderReceiptLines(order, money, { settings, storeName });
  let qrDataUrl: string | undefined;
  if (settings?.showQr) {
    try {
      const marker = parsePosMarker(order.notes);
      qrDataUrl = await QRCode.toDataURL(
        [
          storeName,
          settings.vatNumber ? `VAT:${settings.vatNumber}` : '',
          `Invoice:${order.orderNumber}`,
          `Total:${order.grandTotal.toFixed(2)}`,
          marker?.taxAmount ? `Tax:${marker.taxAmount.toFixed(2)}` : '',
          order.createdAt,
        ].filter(Boolean).join('\n'),
        { width: 256, margin: 1 }
      );
    } catch { qrDataUrl = undefined; }
  }
  return printReceipt(
    `${storeName} — ${params.titlePrefix ?? 'فاتورة'} ${order.orderNumber}`,
    lines,
    settings?.welcomeMessage ?? 'شكراً لزيارتكم — موقعي الإلكتروني',
    { size: settings?.invoiceSize ?? '80', qrDataUrl }
  );
}
