import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  ORGANIZATION_SUBCOLLECTIONS,
  employeeRemovalToFirestore,
  staffAccountUpdateToFirestore,
} from '../services/firestoreDataService';

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8');
const rules = read('../../firestore.rules');
const ctx = read('../contexts/PlatformContext.tsx');
const staffUi = read('../pages/org/sections/OperationsAndSettingsSections.tsx');
const orgUi = read('../pages/platform/OrganizationDetail.tsx');

test('manager edit payload includes name, branches, permissions and status', () => {
  const payload = staffAccountUpdateToFirestore(
    { name: '  أحمد  ', branchIds: ['b1'], permissions: ['orders.view'], isActive: false },
    'T'
  );
  assert.deepEqual(payload, {
    name: 'أحمد',
    branchIds: ['b1'],
    permissions: ['orders.view'],
    isActive: false,
    updatedAt: 'T',
  });
  assert.throws(() => staffAccountUpdateToFirestore({ name: ' ' }, 'T'), /اسم الموظف/);
});

test('employee removal detaches to customer with no org access', () => {
  assert.deepEqual(employeeRemovalToFirestore('T'), {
    role: 'customer',
    organizationId: null,
    branchIds: [],
    permissions: [],
    isActive: true,
    updatedAt: 'T',
  });
});

test('organization cascade covers every known related collection', () => {
  for (const sub of [
    'stores', 'branches', 'products', 'categories', 'orders',
    'appointments', 'auditLogs',
  ]) {
    assert.ok((ORGANIZATION_SUBCOLLECTIONS as readonly string[]).includes(sub), sub);
  }
  const service = read('../services/firestoreDataService.ts');
  assert.match(service, /platformAuditLogs/);
  assert.match(service, /\['invitations', 'organizationId'\]/);
  assert.match(service, /\['serviceRequests', 'orgId'\]/);
  assert.match(service, /deleteDoc\(doc\(db, 'organizations', orgId\)\)/);
});

test('rules: manager edits/removes own employee only, never platform admin', () => {
  assert.match(rules, /hasOnly\(\['name', 'branchIds', 'permissions', 'isActive', 'updatedAt'\]\)/);
  assert.match(rules, /Action 5: Org manager removes own employee/);
  assert.match(rules, /existing\(\)\.role == 'employee' && isOrgManager\(existing\(\)\.organizationId\)/);
  assert.match(rules, /!hasActivePlatformAdminRecord\(uid\)/);
});

test('rules: organization deletion is platform-admin only', () => {
  assert.match(rules, /match \/organizations\/\{orgId\} \{[\s\S]*?allow delete: if isPlatformAdmin\(\);/);
  assert.match(rules, /match \/platformAuditLogs\/\{logId\}/);
  assert.doesNotMatch(rules, /allow delete: if isOrgManager\(orgId\);\n\n      match \/stores/);
});

test('context guards: employee-only delete and typed-name org delete', () => {
  assert.match(ctx, /const deleteEmployee = async/);
  assert.match(ctx, /a\.role === 'employee'/);
  assert.match(ctx, /لا يمكنك حذف حسابك بنفسك/);
  assert.match(ctx, /const deleteOrganization = async/);
  assert.match(ctx, /requireRole\(\['platform_admin'\]\)/);
  assert.match(ctx, /confirmationName\.trim\(\) !== target\.name\.trim\(\)/);
});

test('UI: edit/delete employee and double-confirm organization deletion', () => {
  assert.match(staffUi, /تعديل الموظف ومهامه/);
  assert.match(staffUi, /حذف الموظف/);
  assert.match(staffUi, /يفقد دخول لوحتها فوراً/);
  assert.match(orgUi, /حذف المؤسسة نهائياً/);
  assert.match(orgUi, /تحذير: حذف نهائي لا رجعة فيه/);
  assert.match(orgUi, /اكتب اسم المؤسسة حرفياً/);
  assert.match(orgUi, /deleteName\.trim\(\) !== org\.name\.trim\(\)/);
});
