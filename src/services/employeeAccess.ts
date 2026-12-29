import type { StaffPermissionKey, UserRole } from '../types/metjar';

/**
 * Employee permission enforcement in the dashboard (محمد 2026-12-26):
 * the manager's task checkboxes must actually decide what the
 * employee sees. An employee with only orders.view +
 * orders.update_status for one branch gets an orders home for that
 * branch — no store setup steps, sales totals, branch/customer
 * cards, products or reports. Firestore rules already deny the
 * underlying data (orders by permission+branch, customers manager
 * only); this keeps the UI from showing what the tasks do not allow.
 */
export interface EmployeeHomeVisibility {
  setupSteps: boolean;
  salesTotal: boolean;
  branchesCard: boolean;
  customersCard: boolean;
  productsCard: boolean;
  recentOrders: boolean;
  reportsCard: boolean;
  inventoryCard: boolean;
}

export function employeeHomeVisibility(
  role: UserRole | undefined,
  permissions: StaffPermissionKey[]
): EmployeeHomeVisibility {
  if (role === 'organization_manager') {
    return {
      setupSteps: true, salesTotal: true, branchesCard: true,
      customersCard: true, productsCard: true, recentOrders: true,
      reportsCard: true, inventoryCard: true,
    };
  }
  const has = (perm: StaffPermissionKey) => role === 'employee' && permissions.includes(perm);
  // Cashier-only (POS phase 3): no home cards at all — the POS and
  // invoices are the whole job; sales totals/products/reports hide.
  if (has('pos.cashier')) {
    return {
      setupSteps: false, salesTotal: false, branchesCard: false,
      customersCard: false, productsCard: false, recentOrders: true,
      reportsCard: false, inventoryCard: false,
    };
  }
  const canReport = has('reports.view') && has('orders.view');
  return {
    setupSteps: false,
    salesTotal: canReport,
    branchesCard: false,
    customersCard: false,
    productsCard: has('products.view') || has('products.manage'),
    recentOrders: has('orders.view'),
    reportsCard: canReport,
    inventoryCard: has('inventory.manage'),
  };
}

/** Branches an employee may pick in filters: assigned only. Empty
 * branchIds keeps the legacy meaning "all branches" (rules agree). */
export function visibleBranchesForSession<T extends { id: string }>(
  branches: T[],
  role: UserRole | undefined,
  branchIds: string[]
): T[] {
  if (role !== 'employee' || branchIds.length === 0) return branches;
  return branches.filter((b) => branchIds.includes(b.id));
}

export function employeeCanSeeBranch(
  role: UserRole | undefined,
  branchIds: string[],
  branchId: string
): boolean {
  if (role !== 'employee' || branchIds.length === 0) return true;
  return branchIds.includes(branchId);
}

/** Label for the "all" branch-filter option: an assigned employee
 * never sees «جميع الفروع», only their assigned branches. */
export function allBranchesOptionLabel(
  role: UserRole | undefined,
  branchIds: string[],
  totalBranches: number
): { ar: string; en: string } {
  if (role === 'employee' && branchIds.length > 0 && branchIds.length < totalBranches) {
    return { ar: 'فروعي المكلف بها', en: 'My assigned branches' };
  }
  return { ar: 'جميع الفروع', en: 'All Branches' };
}
