/**
 * POS cashier phase 2 (محمد 2026-12-29): invoice search, reprint /
 * WhatsApp / PDF text, single-item return + exchange, unpaid credit
 * invoices, per-product cost/tax (markers in groceryPos), and
 * suppliers/purchases. Pure helpers here so they are unit tested;
 * screens live in PosSection.tsx / CatalogAndMarketingSections.tsx.
 *
 * Storage honesty:
 *  - returns/exchanges/credit are real orders with the POS marker
 *    (kind=return / payment=credit), so they ride the published
 *    order rules and the normal lifecycle (confirming a return
 *    restocks tracked stock — PlatformContext.updateOrderStatus);
 *  - suppliers/purchases are private business data, so they get
 *    their own org subcollections with PREPARED rules (manager or
 *    inventory.manage employee) — never the public store palette.
 *    Until محمد approves publishing those rules, saving them is
 *    denied and the UI says so plainly instead of faking success.
 */
import {
  normalizeArabicSearch, parseCreditSettlement, parsePosMarker,
  smartSearchMatch, type PosMarker,
} from './groceryPos';
import { orderReceiptLines } from './posCashier';
import type { Order, OrderItem } from '../types/metjar';

const round2 = (n: number): number => Math.round(n * 100) / 100;

/* ---------------- Invoice search ---------------- */

export type InvoiceKindFilter = 'all' | 'pos_sale' | 'pos_return' | 'credit_pending' | 'website';

export interface InvoiceSearchFilters {
  /** Invoice number / customer name / phone / item name. */
  query: string;
  /** Local YYYY-MM-DD, inclusive; '' = open. */
  dateFrom: string;
  dateTo: string;
  /** Cashier name from the POS marker; '' = all. */
  cashier: string;
  kind: InvoiceKindFilter;
}

export const EMPTY_INVOICE_FILTERS: InvoiceSearchFilters = {
  query: '', dateFrom: '', dateTo: '', cashier: '', kind: 'all',
};

const localDayKey = (iso: string): string => {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export function invoiceKind(order: Pick<Order, 'notes' | 'status'>): Exclude<InvoiceKindFilter, 'all'> {
  const marker = parsePosMarker(order.notes);
  if (!marker) return 'website';
  if (marker.kind === 'return') return 'pos_return';
  if (marker.payment === 'credit' && order.status !== 'completed' && order.status !== 'cancelled') {
    return 'credit_pending';
  }
  return 'pos_sale';
}

export function invoiceKindLabelAr(order: Pick<Order, 'notes' | 'status'>): string {
  switch (invoiceKind(order)) {
    case 'pos_return': return 'مرتجع كاشير';
    case 'credit_pending': return 'آجل — غير مدفوعة';
    case 'website': return 'طلب موقع';
    default: {
      const marker = parsePosMarker(order.notes);
      return marker?.payment === 'credit' ? 'آجل — سُددت' : 'بيع كاشير';
    }
  }
}

/** Distinct cashier names seen on POS invoices, for the filter list. */
export function cashierNames(orders: Array<Pick<Order, 'notes'>>): string[] {
  const names = new Set<string>();
  for (const order of orders) {
    const cashier = parsePosMarker(order.notes)?.cashier.trim();
    if (cashier) names.add(cashier);
  }
  return [...names].sort((a, b) => a.localeCompare(b, 'ar'));
}

/**
 * Search invoices/orders by number, date range and cashier (plus
 * customer/phone/item in the same box). Newest first, capped so a
 * huge history never freezes the cashier screen.
 */
export function searchInvoices(
  orders: Order[],
  orgId: string,
  filters: InvoiceSearchFilters,
  limit = 50
): Order[] {
  const q = filters.query.trim();
  const qNorm = normalizeArabicSearch(q).replace(/[^a-z0-9]/gi, '');
  return orders
    .filter((order) => {
      if (order.orgId !== orgId) return false;
      const day = localDayKey(order.createdAt);
      if (filters.dateFrom && day < filters.dateFrom) return false;
      if (filters.dateTo && day > filters.dateTo) return false;
      if (filters.kind !== 'all' && invoiceKind(order) !== filters.kind) return false;
      const marker = parsePosMarker(order.notes);
      if (filters.cashier && (marker?.cashier ?? '') !== filters.cashier) return false;
      if (!q) return true;
      const numberNorm = normalizeArabicSearch(order.orderNumber).replace(/[^a-z0-9]/gi, '');
      if (qNorm && (numberNorm.includes(qNorm) || order.id.toLowerCase().includes(q.toLowerCase()))) {
        return true;
      }
      return smartSearchMatch(
        q,
        `${order.orderNumber} ${order.customerName} ${order.customerPhone} ` +
        `${marker?.cashier ?? ''} ${order.items.map((i) => i.productName).join(' ')}`
      );
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .slice(0, Math.max(1, limit));
}

/* ---------------- Receipt text / WhatsApp ---------------- */

/** Plain-text invoice (WhatsApp message body / share text). */
export function invoiceText(
  order: Order,
  storeName: string,
  money: (n: number) => string
): string {
  const marker = parsePosMarker(order.notes);
  const title = marker?.kind === 'return'
    ? `فاتورة مرتجع ${order.orderNumber}`
    : `فاتورة ${order.orderNumber}`;
  return [
    `${storeName} — ${title}`,
    ...orderReceiptLines(order, money),
    'شكراً لزيارتكم',
  ].join('\n');
}

/**
 * Saudi mobile -> wa.me international digits; '' when the stored
 * phone is not a usable mobile (the caller then opens the WhatsApp
 * share picker with the text only, never a wrong number).
 */
export function whatsappDigits(phone: string | null | undefined): string {
  let digits = normalizeArabicSearch(phone ?? '').replace(/[^0-9]/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (/^05\d{8}$/.test(digits)) return `966${digits.slice(1)}`;
  if (/^5\d{8}$/.test(digits)) return `966${digits}`;
  if (/^9665\d{8}$/.test(digits)) return digits;
  return '';
}

export function invoiceWhatsAppUrl(
  order: Order,
  storeName: string,
  money: (n: number) => string
): string {
  const text = encodeURIComponent(invoiceText(order, storeName, money));
  const digits = whatsappDigits(order.customerPhone);
  return digits ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`;
}

/* ---------------- Single-item return + exchange ---------------- */

/** Identity of one sold line: product + exact selections. */
export function orderItemKey(item: Pick<OrderItem, 'productId' | 'selectedOptions' | 'selectedAddons'>): string {
  const opts = item.selectedOptions.map((o) => `${o.groupName}=${o.choiceLabel}`).sort().join(',');
  const adds = item.selectedAddons.map((a) => `${a.groupName}=${a.itemLabel}`).sort().join(',');
  return `${item.productId}|${opts}|${adds}`;
}

/**
 * Quantity of one original line already returned, from completed /
 * in-flight return orders linked to the original invoice. Cancelled
 * returns do not count. Legacy full returns recorded only as
 * appointment notes (pre-phase-2) are invisible here — the UI warns
 * the cashier to check before returning an old invoice twice.
 */
export function returnedQtyFor(
  original: Pick<Order, 'id'>,
  allOrders: Array<Pick<Order, 'notes' | 'status' | 'items'>>,
  item: OrderItem
): number {
  const key = orderItemKey(item);
  let returned = 0;
  for (const order of allOrders) {
    if (order.status === 'cancelled') continue;
    const marker = parsePosMarker(order.notes);
    if (marker?.kind !== 'return' || marker.ofOrder !== original.id) continue;
    for (const line of order.items) {
      if (orderItemKey(line) === key) returned += line.quantity;
    }
  }
  return returned;
}

export function returnableQty(
  original: Order,
  allOrders: Array<Pick<Order, 'notes' | 'status' | 'items'>>,
  item: OrderItem
): number {
  return Math.max(0, item.quantity - returnedQtyFor(original, allOrders, item));
}

export interface ReturnLineRequest {
  item: OrderItem;
  qty: number;
}

export interface ReturnOrderDraft {
  items: OrderItem[];
  subtotal: number;
  discountTotal: number;
  grandTotal: number;
}

/**
 * Price a return from what the customer ACTUALLY paid on the
 * original invoice: each line's lineTotal already carries offers,
 * item/invoice discounts and folded tax, so the refund share is
 * lineTotal * returnedQty / soldQty — never today's catalog price.
 * Components are folded into unitBasePrice so the rules line
 * equation holds exactly. Delivery fee is not refunded.
 */
export function buildReturnDraft(lines: ReturnLineRequest[]): ReturnOrderDraft {
  const items: OrderItem[] = [];
  for (const { item, qty } of lines) {
    const returnQty = Math.floor(qty);
    if (returnQty < 1 || item.quantity < 1) continue;
    const capped = Math.min(returnQty, item.quantity);
    const refund = round2((item.lineTotal * capped) / item.quantity);
    const unit = capped > 0 ? Math.round((refund / capped) * 1e6) / 1e6 : 0;
    items.push({
      productId: item.productId,
      productName: item.productName,
      quantity: capped,
      unitBasePrice: unit,
      optionsTotal: 0,
      addonsTotal: 0,
      discountPerUnit: 0,
      lineTotal: round2(unit * capped),
      selectedOptions: item.selectedOptions,
      selectedAddons: item.selectedAddons,
    });
  }
  if (items.length === 0) throw new Error('اختر صنفاً وكمية للمرتجع أولاً.');
  const subtotal = round2(items.reduce((sum, i) => sum + i.lineTotal, 0));
  if (subtotal <= 0) throw new Error('قيمة المرتجع صفر؛ لا يمكن إصدار فاتورة مرتجع بها.');
  return { items, subtotal, discountTotal: 0, grandTotal: subtotal };
}

/** Exchange difference: positive = customer pays, negative = refund. */
export function exchangeDifference(returnAmount: number, newSaleTotal: number): number {
  return round2(newSaleTotal - returnAmount);
}

export function exchangeDifferenceLabelAr(returnAmount: number, newSaleTotal: number): string {
  const diff = exchangeDifference(returnAmount, newSaleTotal);
  if (diff > 0) return `الفرق على العميل: ${diff.toFixed(2)} ر.س`;
  if (diff < 0) return `يُرجع للعميل: ${Math.abs(diff).toFixed(2)} ر.س`;
  return 'لا فرق — الاستبدال متساوٍ';
}

/* ---------------- Credit (آجل) follow-up ---------------- */

export interface CreditSummary {
  pending: Order[];
  pendingTotal: number;
  overdue: Order[];
}

/** Unpaid credit invoices, oldest first, with the overdue subset. */
export function creditSummary(orders: Order[], orgId: string, todayKey: string): CreditSummary {
  const pending = orders
    .filter((o) => o.orgId === orgId && invoiceKind(o) === 'credit_pending')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const overdue = pending.filter((o) => {
    const due = parsePosMarker(o.notes)?.dueDate;
    return Boolean(due && due < todayKey);
  });
  return {
    pending,
    pendingTotal: round2(pending.reduce((sum, o) => sum + o.grandTotal, 0)),
    overdue,
  };
}

export function creditReminderText(
  order: Order,
  storeName: string,
  money: (n: number) => string
): string {
  const due = parsePosMarker(order.notes)?.dueDate;
  return [
    `مرحباً ${order.customerName}،`,
    `تذكير بفاتورة آجلة من ${storeName} رقم ${order.orderNumber} بقيمة ${money(order.grandTotal)}` +
      (due ? ` تستحق بتاريخ ${due}.` : '.'),
    'شكراً لتعاملكم معنا.',
  ].join('\n');
}

export function creditReminderWhatsAppUrl(
  order: Order,
  storeName: string,
  money: (n: number) => string
): string {
  const text = encodeURIComponent(creditReminderText(order, storeName, money));
  const digits = whatsappDigits(order.customerPhone);
  return digits ? `https://wa.me/${digits}?text=${text}` : `https://wa.me/?text=${text}`;
}

/** Settlement label for a settled credit invoice, '' when not settled. */
export function creditSettledLabelAr(order: Order): string {
  const marker: PosMarker | null = parsePosMarker(order.notes);
  if (marker?.payment !== 'credit' || order.status !== 'completed') return '';
  const settled = parseCreditSettlement(order.timeline);
  return settled
    ? `آجل — سُددت ${settled.payment === 'card' ? 'بالشبكة' : 'نقداً'}`
    : 'آجل — سُددت';
}

/* ---------------- Suppliers & purchases ---------------- */

export interface Supplier {
  id: string;
  orgId: string;
  name: string;
  phone: string;
  notes: string;
  createdAt: string;
}

export interface PurchaseLine {
  productId: string;
  productName: string;
  quantity: number;
  unitCost: number;
}

export interface Purchase {
  id: string;
  orgId: string;
  supplierId: string;
  supplierName: string;
  invoiceNumber: string;
  /** YYYY-MM-DD */
  date: string;
  branchId: string;
  lines: PurchaseLine[];
  total: number;
  notes: string;
  createdByName: string;
  createdAt: string;
}

export function purchaseTotal(lines: PurchaseLine[]): number {
  return round2(lines.reduce(
    (sum, l) => sum + Math.max(0, l.quantity) * Math.max(0, l.unitCost), 0
  ));
}

/** Arabic validation error or '' for a supplier form. */
export function supplierError(name: string, phone: string): string {
  if (name.trim().length < 2) return 'اكتب اسم المورد.';
  if (phone.trim() && phone.replace(/[^0-9+]/g, '').length < 9) {
    return 'رقم جوال المورد غير صحيح؛ اكتبه كاملاً أو اتركه فارغاً.';
  }
  return '';
}

/** Arabic validation error or '' for a purchase invoice form. */
export function purchaseError(params: {
  supplierId: string;
  lines: PurchaseLine[];
}): string {
  if (!params.supplierId) return 'اختر المورد أولاً.';
  const valid = params.lines.filter((l) => l.productId && l.quantity > 0);
  if (valid.length === 0) return 'أضف صنفاً واحداً على الأقل بكمية أكبر من صفر.';
  if (params.lines.some((l) => l.productId && (!Number.isFinite(l.unitCost) || l.unitCost < 0))) {
    return 'سعر تكلفة أحد الأصناف غير صحيح.';
  }
  if (params.lines.some((l) => l.productId && l.quantity > 100000)) {
    return 'كمية أحد الأصناف كبيرة جداً؛ راجعها.';
  }
  return '';
}

/** Stock increase per product from a purchase (same product merged). */
export function purchaseStockDeltas(lines: PurchaseLine[]): Map<string, number> {
  const deltas = new Map<string, number>();
  for (const line of lines) {
    if (!line.productId || !(line.quantity > 0)) continue;
    deltas.set(line.productId, round2((deltas.get(line.productId) ?? 0) + line.quantity));
  }
  return deltas;
}
