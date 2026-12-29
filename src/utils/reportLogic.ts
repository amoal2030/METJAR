import { Order } from '../types/metjar';
import { parsePosMarker } from '../services/groceryPos';

/**
 * Report math, kept pure for regression tests.
 *
 * - The date filter compares the order's LOCAL calendar day (the day
 *   the manager sees on their wall clock), not the UTC date slice of
 *   the ISO timestamp — an order placed at 00:30 Riyadh time belongs
 *   to that local day, not the previous UTC day.
 * - Average order value excludes cancelled orders from BOTH the
 *   revenue numerator and the order-count denominator.
 */
export function localDateKey(value: string | Date): string {
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export interface ReportFilters {
  branchId: string; // 'all' or a branch id
  status: string; // 'all' or an OrderStatus
  fromDate: string; // local YYYY-MM-DD or ''
  toDate: string; // local YYYY-MM-DD or ''
}

export function filterReportOrders(
  orders: Order[],
  orgId: string,
  filters: ReportFilters
): Order[] {
  return orders.filter((o) => {
    if (o.orgId !== orgId) return false;
    if (filters.branchId !== 'all' && o.branchId !== filters.branchId) return false;
    if (filters.status !== 'all' && o.status !== filters.status) return false;
    if (filters.fromDate || filters.toDate) {
      const day = localDateKey(o.createdAt);
      if (filters.fromDate && day < filters.fromDate) return false;
      if (filters.toDate && day > filters.toDate) return false;
    }
    return true;
  });
}

export interface ReportStats {
  /** Orders matching the filters, cancelled included. */
  filteredCount: number;
  /** Non-cancelled orders — the average's denominator. */
  countedCount: number;
  /** Revenue from non-cancelled orders only. */
  totalRevenue: number;
  /** totalRevenue / countedCount (0 when there are none). */
  averageOrderValue: number;
}

/**
 * Signed revenue of one order (POS phase 2): a return invoice is
 * money OUT (-grandTotal), an unpaid credit invoice is not revenue
 * yet (0 until settled/completed), everything else counts normally.
 */
export function orderSignedRevenue(order: Order): number {
  const marker = parsePosMarker(order.notes);
  if (marker?.kind === 'return') return -order.grandTotal;
  if (marker?.payment === 'credit' && order.status !== 'completed') return 0;
  return order.grandTotal;
}

export function computeReportStats(orders: Order[]): ReportStats {
  const counted = orders.filter((o) => o.status !== 'cancelled' && o.paymentStatus !== 'failed');
  const totalRevenue = counted.reduce((sum, o) => sum + orderSignedRevenue(o), 0);
  return {
    filteredCount: orders.length,
    countedCount: counted.length,
    totalRevenue,
    averageOrderValue: counted.length > 0 ? totalRevenue / counted.length : 0,
  };
}

// ---------------------------------------------------------- periods
// محمد 2026-12-26: one-tap report periods (today / weekly / monthly /
// yearly / custom) with comparison against the previous period, so a
// non-technical manager can run the store online without picking dates.

export type ReportPeriod = 'today' | 'week' | 'month' | 'year' | 'custom';

export interface DateRange {
  fromDate: string; // local YYYY-MM-DD
  toDate: string; // local YYYY-MM-DD
}

function addDaysKey(key: string, days: number): string {
  const [y, m, d] = key.split('-').map(Number);
  const date = new Date(y, m - 1, d + days);
  return localDateKey(date);
}

function daysBetweenInclusive(fromDate: string, toDate: string): number {
  const [fy, fm, fd] = fromDate.split('-').map(Number);
  const [ty, tm, td] = toDate.split('-').map(Number);
  const ms = new Date(ty, tm - 1, td).getTime() - new Date(fy, fm - 1, fd).getTime();
  return Math.round(ms / 86400000) + 1;
}

/** Range for a preset period ending today (local calendar). Week =
 * last 7 days, month = current calendar month, year = current year. */
export function reportPeriodRange(period: Exclude<ReportPeriod, 'custom'>, now = new Date()): DateRange {
  const today = localDateKey(now);
  if (period === 'today') return { fromDate: today, toDate: today };
  if (period === 'week') return { fromDate: addDaysKey(today, -6), toDate: today };
  if (period === 'month') {
    return { fromDate: `${today.slice(0, 8)}01`, toDate: today };
  }
  return { fromDate: `${today.slice(0, 4)}-01-01`, toDate: today };
}

/** The equally-long range immediately before `range`, for comparison. */
export function previousRange(range: DateRange): DateRange {
  const length = daysBetweenInclusive(range.fromDate, range.toDate);
  const toDate = addDaysKey(range.fromDate, -1);
  return { fromDate: addDaysKey(toDate, -(length - 1)), toDate };
}

/** Percent change vs previous; null when previous is 0 (no honest %). */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return current === 0 ? 0 : null;
  return ((current - previous) / Math.abs(previous)) * 100;
}

// ------------------------------------------------------- payment filter

export type ReportPaymentFilter = 'all' | 'cod' | 'electronic' | 'pos_cash' | 'pos_card' | 'pos_mixed' | 'pos_credit' | 'pos_return';

/**
 * POS sales ride in the COD order shape the rules require, but they
 * are paid at the cashier — reports must not count them as unpaid
 * cash-on-delivery (محمد 2026-12-29).
 */
export function orderPaymentKind(order: Order): 'cod' | 'electronic' | 'pos_cash' | 'pos_card' | 'pos_mixed' | 'pos_credit' | 'pos_return' {
  const marker = parsePosMarker(order.notes);
  if (marker?.kind === 'return') return 'pos_return';
  if (marker?.kind === 'sale') {
    return marker.payment === 'mixed' ? 'pos_mixed'
      : marker.payment === 'card' ? 'pos_card'
      : marker.payment === 'credit' ? 'pos_credit'
      : 'pos_cash';
  }
  return order.paymentMethod === 'cash_on_delivery' ? 'cod' : 'electronic';
}

export function filterReportOrdersFull(
  orders: Order[],
  orgId: string,
  filters: ReportFilters & { payment: ReportPaymentFilter }
): Order[] {
  return filterReportOrders(orders, orgId, filters).filter(
    (o) => filters.payment === 'all' || orderPaymentKind(o) === filters.payment
  );
}

// ----------------------------------------------------- detailed report

export interface RankedRow {
  name: string;
  orders: number;
  qty: number;
  revenue: number;
}

export interface SeriesPoint {
  label: string; // YYYY-MM-DD (daily) or YYYY-MM (monthly)
  orders: number;
  revenue: number;
}

export interface DetailedReport {
  stats: ReportStats;
  cancelledCount: number;
  cancellationRate: number; // % of filtered orders
  cod: { orders: number; revenue: number };
  electronic: { orders: number; revenue: number };
  posCash: { orders: number; revenue: number };
  posCard: { orders: number; revenue: number };
  topProducts: RankedRow[];
  topCategories: RankedRow[];
  topCustomers: RankedRow[];
  topBranches: RankedRow[];
  /** 24 buckets by local hour, non-cancelled orders. */
  peakHours: { hour: number; orders: number; revenue: number }[];
  peakHour: { hour: number; orders: number } | null;
  series: SeriesPoint[];
  seriesGranularity: 'day' | 'month';
}

function rank(map: Map<string, RankedRow>, limit = 10): RankedRow[] {
  return Array.from(map.values())
    .sort((a, b) => b.revenue - a.revenue || b.qty - a.qty || b.orders - a.orders)
    .slice(0, limit);
}

function bump(map: Map<string, RankedRow>, key: string, name: string, qty: number, revenue: number, sign: 1 | -1 = 1) {
  const row = map.get(key) ?? { name, orders: 0, qty: 0, revenue: 0 };
  row.orders += sign;
  row.qty += qty;
  row.revenue += revenue;
  map.set(key, row);
}

/**
 * Full report from REAL orders only — nothing invented. Cancelled
 * orders count in the cancellation rate but never in revenue,
 * rankings, peak hours or the series. Category names resolve through
 * the org's current catalog (productId -> category); items whose
 * product was deleted fall under «غير مصنّف» honestly.
 */
export function computeDetailedReport(
  orders: Order[],
  catalog: { products: { id: string; categoryId: string }[]; categories: { id: string; name: string }[] },
  range: DateRange
): DetailedReport {
  const stats = computeReportStats(orders);
  const counted = orders.filter((o) => o.status !== 'cancelled' && o.paymentStatus !== 'failed');
  const cancelledCount = orders.filter((o) => o.status === 'cancelled').length;

  const cod = { orders: 0, revenue: 0 };
  const electronic = { orders: 0, revenue: 0 };
  const posCash = { orders: 0, revenue: 0 };
  const posCard = { orders: 0, revenue: 0 };
  const products = new Map<string, RankedRow>();
  const categories = new Map<string, RankedRow>();
  const customers = new Map<string, RankedRow>();
  const branches = new Map<string, RankedRow>();
  const hours = Array.from({ length: 24 }, (_, hour) => ({ hour, orders: 0, revenue: 0 }));

  const categoryOfProduct = new Map(catalog.products.map((p) => [p.id, p.categoryId]));
  const categoryName = new Map(catalog.categories.map((c) => [c.id, c.name]));

  // Monthly buckets when the range spans more than ~62 days (yearly
  // report), daily otherwise — the chart stays readable either way.
  const spanDays = daysBetweenInclusive(range.fromDate, range.toDate);
  const granularity: 'day' | 'month' = spanDays > 62 ? 'month' : 'day';
  const seriesMap = new Map<string, SeriesPoint>();
  if (granularity === 'day') {
    for (let i = 0; i < spanDays; i += 1) {
      const label = addDaysKey(range.fromDate, i);
      seriesMap.set(label, { label, orders: 0, revenue: 0 });
    }
  } else {
    let cursor = `${range.fromDate.slice(0, 7)}-01`;
    while (cursor <= range.toDate) {
      const label = cursor.slice(0, 7);
      seriesMap.set(label, { label, orders: 0, revenue: 0 });
      const [y, m] = cursor.split('-').map(Number);
      cursor = localDateKey(new Date(y, m, 1));
    }
  }

  for (const order of counted) {
    const kind = orderPaymentKind(order);
    const signed = orderSignedRevenue(order);
    // A return invoice un-sells: it must subtract from order and
    // piece counts alike, or a category reads «6 طلب · 4 قطعة»
    // (manual live test 2026-12-29). Sign comes from the marker,
    // not the revenue, so an unpaid credit sale (revenue 0 until
    // settled) still counts its pieces as sold.
    const sign: 1 | -1 = parsePosMarker(order.notes)?.kind === 'return' ? -1 : 1;
    const bucket = kind === 'cod' ? cod : kind === 'pos_cash' ? posCash : kind === 'pos_card' ? posCard : electronic;
    bucket.orders += 1;
    bucket.revenue += signed;

    const itemsQty = order.items.reduce((sum, item) => sum + item.quantity, 0) * sign;
    bump(customers, order.customerPhone || order.customerName, order.customerName || order.customerPhone, itemsQty, signed, sign);
    bump(branches, order.branchId || order.branchName, order.branchName || '—', itemsQty, signed, sign);

    const seenProducts = new Set<string>();
    const seenCategories = new Set<string>();
    for (const item of order.items) {
      const productRow = products.get(item.productId) ?? { name: item.productName, orders: 0, qty: 0, revenue: 0 };
      if (!seenProducts.has(item.productId)) { productRow.orders += sign; seenProducts.add(item.productId); }
      productRow.qty += item.quantity * sign;
      productRow.revenue += item.lineTotal * sign;
      products.set(item.productId, productRow);

      const categoryId = categoryOfProduct.get(item.productId) ?? '';
      const categoryRow = categories.get(categoryId) ?? {
        name: categoryName.get(categoryId) ?? 'غير مصنّف',
        orders: 0, qty: 0, revenue: 0,
      };
      if (!seenCategories.has(categoryId)) { categoryRow.orders += sign; seenCategories.add(categoryId); }
      categoryRow.qty += item.quantity * sign;
      categoryRow.revenue += item.lineTotal * sign;
      categories.set(categoryId, categoryRow);
    }

    const created = new Date(order.createdAt);
    if (!Number.isNaN(created.getTime())) {
      const hourBucket = hours[created.getHours()];
      hourBucket.orders += 1;
      hourBucket.revenue += signed;
      const dayKey = localDateKey(created);
      const label = granularity === 'day' ? dayKey : dayKey.slice(0, 7);
      const point = seriesMap.get(label);
      if (point) { point.orders += 1; point.revenue += signed; }
    }
  }

  const peak = hours.reduce<{ hour: number; orders: number } | null>(
    (best, h) => (h.orders > 0 && (!best || h.orders > best.orders) ? { hour: h.hour, orders: h.orders } : best),
    null
  );

  return {
    stats,
    cancelledCount,
    cancellationRate: orders.length > 0 ? (cancelledCount / orders.length) * 100 : 0,
    cod,
    electronic,
    posCash,
    posCard,
    topProducts: rank(products),
    topCategories: rank(categories),
    topCustomers: rank(customers),
    topBranches: rank(branches),
    peakHours: hours,
    peakHour: peak,
    series: Array.from(seriesMap.values()),
    seriesGranularity: granularity,
  };
}

// ------------------------------------------------- appointments report

export interface AppointmentLike {
  branchId: string;
  status: string;
  doctor: string;
  date: string; // appointment day YYYY-MM-DD
  createdAt: string;
}

export interface AppointmentsReport {
  total: number;
  byStatus: { status: string; count: number }[];
  topDoctors: { name: string; count: number }[];
  cancelledRate: number;
}

/** Hospital report in its own terms: appointments in the period by
 * appointment date, doctor load, cancellations. Real requests only. */
export function computeAppointmentsReport(
  appointments: AppointmentLike[],
  filters: { branchId: string; range: DateRange }
): AppointmentsReport {
  const inRange = appointments.filter((a) => {
    if (filters.branchId !== 'all' && a.branchId !== filters.branchId) return false;
    const day = a.date || localDateKey(a.createdAt);
    return day >= filters.range.fromDate && day <= filters.range.toDate;
  });
  const statusMap = new Map<string, number>();
  const doctorMap = new Map<string, number>();
  for (const a of inRange) {
    statusMap.set(a.status, (statusMap.get(a.status) ?? 0) + 1);
    if (a.doctor && a.status !== 'cancelled') doctorMap.set(a.doctor, (doctorMap.get(a.doctor) ?? 0) + 1);
  }
  const cancelled = statusMap.get('cancelled') ?? 0;
  return {
    total: inRange.length,
    byStatus: Array.from(statusMap.entries()).map(([status, count]) => ({ status, count })),
    topDoctors: Array.from(doctorMap.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10),
    cancelledRate: inRange.length > 0 ? (cancelled / inRange.length) * 100 : 0,
  };
}
