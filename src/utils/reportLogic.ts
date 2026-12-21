import { Order } from '../types/metjar';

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

export function computeReportStats(orders: Order[]): ReportStats {
  const counted = orders.filter((o) => o.status !== 'cancelled');
  const totalRevenue = counted.reduce((sum, o) => sum + o.grandTotal, 0);
  return {
    filteredCount: orders.length,
    countedCount: counted.length,
    totalRevenue,
    averageOrderValue: counted.length > 0 ? totalRevenue / counted.length : 0,
  };
}
