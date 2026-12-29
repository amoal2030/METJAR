import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  allBranchesOptionLabel,
  employeeCanSeeBranch,
  employeeHomeVisibility,
  visibleBranchesForSession,
} from '../services/employeeAccess';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('orders-only employee home: no setup, sales, branches, customers, products or reports', () => {
  // محمد screenshot 2026-12-26: عبدالله سعد, branch بروستد only,
  // permissions orders.view + orders.update_status only.
  const vis = employeeHomeVisibility('employee', ['orders.view', 'orders.update_status']);
  assert.deepEqual(vis, {
    setupSteps: false, salesTotal: false, branchesCard: false,
    customersCard: false, productsCard: false, recentOrders: true,
    reportsCard: false, inventoryCard: false,
  });
});

test('each permission opens only its own home card', () => {
  assert.equal(employeeHomeVisibility('employee', ['products.view']).productsCard, true);
  assert.equal(employeeHomeVisibility('employee', ['products.view']).recentOrders, false);
  assert.equal(employeeHomeVisibility('employee', ['inventory.manage']).inventoryCard, true);
  // Reports need reports.view AND orders.view (data source).
  assert.equal(employeeHomeVisibility('employee', ['reports.view']).salesTotal, false);
  const rep = employeeHomeVisibility('employee', ['reports.view', 'orders.view']);
  assert.equal(rep.salesTotal, true);
  assert.equal(rep.reportsCard, true);
  assert.equal(rep.customersCard, false);
  // Manager unchanged.
  assert.equal(employeeHomeVisibility('organization_manager', []).setupSteps, true);
});

test('assigned employee branch filter lists only assigned branches, never all', () => {
  const branches = [{ id: 'b_brosted' }, { id: 'b_majd' }, { id: 'b_mishwar' }, { id: 'b_m' }];
  assert.deepEqual(
    visibleBranchesForSession(branches, 'employee', ['b_brosted']).map((b) => b.id),
    ['b_brosted']
  );
  assert.equal(employeeCanSeeBranch('employee', ['b_brosted'], 'b_majd'), false);
  assert.equal(employeeCanSeeBranch('employee', ['b_brosted'], 'b_brosted'), true);
  assert.equal(allBranchesOptionLabel('employee', ['b_brosted'], 4).ar, 'فروعي المكلف بها');
  assert.equal(allBranchesOptionLabel('organization_manager', [], 4).ar, 'جميع الفروع');
});

test('UI wiring: employee home gated, orders/reports branch-scoped, appointments manager-only', () => {
  const home = read('../pages/org/sections/StoreAndBranchesSections.tsx');
  assert.match(home, /session\?\.role === 'employee'/);
  assert.match(home, /employeeHomeVisibility\(session\.role, session\.permissions\)/);
  assert.match(home, /أحدث طلبات فرعك/);
  const ops = read('../pages/org/sections/OperationsAndSettingsSections.tsx');
  assert.match(ops, /visibleBranchesForSession\(allBranches, session\?\.role/);
  assert.match(ops, /session\?\.role === 'organization_manager' && \(/);
  assert.match(ops, /canUpdateStatus = session\?\.role === 'organization_manager' \|\| hasPermission\('orders\.update_status'\)/);
  const reports = read('../pages/org/sections/ReportsSection.tsx');
  assert.match(reports, /scopedOrders/);
  assert.doesNotMatch(reports, /filterReportOrdersFull\(db\.orders/);
  const dash = read('../pages/org/OrgDashboard.tsx');
  assert.match(dash, /isOrgAdmin && sub\.status === 'active'/);
});

test('rules enforce orders permission+branch; customers only manager/cashier (phase 3 prepared)', () => {
  const rules = read('../../firestore.rules');
  assert.match(rules, /employeeHasPermission\(orgId, 'orders\.view'\) && employeeAssignedToBranch\(orgId, existing\(\)\.branchId\)/);
  assert.match(rules, /'orders\.update_status' in u\.permissions &&\s+userBranchAllowedData\(u, existingData\.branchId\)/);
  const customers = rules.slice(rules.indexOf('match /customers/'));
  // Phase 3 prepared widening: ONLY the pos.cashier permission may
  // reach customers (loyalty/credit), never a generic employee.
  assert.match(customers.slice(0, 900), /employeeHasPermission\(orgId, 'pos\.cashier'\)/);
  assert.doesNotMatch(
    customers.slice(0, 900),
    /employeeHasPermission\(orgId, '(orders|products|inventory|reports)/
  );
});
