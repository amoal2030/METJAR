import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isLoginMethodAllowedForPortal,
  isResolvedRoleAuthorizedForPortal,
} from '../services/authService';
import { createEmptyDatabaseState } from '../services/storageService';
import { verifyAndBuildOrderPricing } from '../services/pricingEngine';
import type { Branch, Offer, Product } from '../types/metjar';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const blueprintPath = path.resolve(process.cwd(), 'firebase-blueprint.json');
const rules = fs.readFileSync(rulesPath, 'utf8');
const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf8')) as {
  firestore: Record<string, unknown>;
};

test('1. Customer login method is strictly restricted to Google only', () => {
  assert.equal(isLoginMethodAllowedForPortal('customer', 'google'), true);
  assert.equal(isLoginMethodAllowedForPortal('customer', 'password'), false);
});

test('2. Employee, Organization Manager, and Platform Admin allow Email/Password and Google', () => {
  for (const role of ['employee', 'organization_manager', 'platform_admin'] as const) {
    assert.equal(isLoginMethodAllowedForPortal(role, 'google'), true);
    assert.equal(isLoginMethodAllowedForPortal(role, 'password'), true);
  }
});

test('3. Privilege escalation guard prevents customers from accessing staff/manager/admin portals via Google', () => {
  assert.equal(isResolvedRoleAuthorizedForPortal('customer', 'customer'), true);
  assert.equal(isResolvedRoleAuthorizedForPortal('employee', 'customer'), false);
  assert.equal(isResolvedRoleAuthorizedForPortal('organization_manager', 'customer'), false);
  assert.equal(isResolvedRoleAuthorizedForPortal('platform_admin', 'customer'), false);
});

test('4. Cross-role portal boundaries reject mismatched roles', () => {
  assert.equal(isResolvedRoleAuthorizedForPortal('organization_manager', 'employee'), false);
  assert.equal(isResolvedRoleAuthorizedForPortal('platform_admin', 'employee'), false);
  assert.equal(isResolvedRoleAuthorizedForPortal('platform_admin', 'organization_manager'), false);
  assert.equal(isResolvedRoleAuthorizedForPortal('employee', 'organization_manager'), false);

  assert.equal(isResolvedRoleAuthorizedForPortal('employee', 'employee'), true);
  assert.equal(isResolvedRoleAuthorizedForPortal('organization_manager', 'organization_manager'), true);
  assert.equal(isResolvedRoleAuthorizedForPortal('platform_admin', 'platform_admin'), true);
});

test('5. Initial workspace starts empty with zero mock organizations, stores, or accounts', () => {
  const empty = createEmptyDatabaseState();
  assert.equal(empty.organizations.length, 0);
  assert.equal(empty.stores.length, 0);
  assert.equal(empty.branches.length, 0);
  assert.equal(empty.products.length, 0);
  assert.equal(empty.accounts.length, 0);
  assert.equal(empty.invitations.length, 0);
  assert.equal(empty.orders.length, 0);
});

test('6. Blueprint parity: every collection in firebase-blueprint.json has an explicit match block in firestore.rules', () => {
  const expectedMatchTokens = [
    'match /platform_admins/{uid}',
    'match /platformSettings/{settingId}',
    'match /users/{uid}',
    'match /invitations/{inviteId}',
    'match /organizations/{orgId}',
    'match /stores/{storeId}',
    'match /branches/{branchId}',
    'match /categories/{catId}',
    'match /optionGroups/{groupId}',
    'match /addonGroups/{groupId}',
    'match /products/{productId}',
    'match /branchOverrides/{overrideId}',
    'match /offers/{offerId}',
    'match /offerHistory/{entryId}',
    'match /banners/{bannerId}',
    'match /orders/{orderId}',
    'match /customers/{customerId}',
    'match /domains/{domainId}',
    'match /auditLogs/{logId}',
  ];

  assert.equal(Object.keys(blueprint.firestore).length, expectedMatchTokens.length);
  for (const token of expectedMatchTokens) {
    assert.ok(rules.includes(token), `Missing match block in firestore.rules: ${token}`);
  }
});

test('7. Zero-trust invariants: default deny, locked platform_admins, no open reads/writes', () => {
  assert.match(rules, /match \/\s*\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(rules, /match \/platform_admins\/\{uid\}[\s\S]*allow list, create, update, delete: if false;/);
  assert.doesNotMatch(rules, /allow\s+(read|write|get|list|create|update|delete)\s*:\s*if\s+true\s*;/);
  assert.match(rules, /function isValidId\(id\)/);
});

test('8. Vulnerability fixes verified: customers & auditLogs closed, org manager cannot create/unsuspend org', () => {
  // Customers: cannot overwrite arbitrary customerId or modify ordersCount/totalSpent
  assert.match(rules, /match \/customers\/\{customerId\}[\s\S]*incoming\(\)\.ordersCount == 0[\s\S]*incoming\(\)\.totalSpent == 0/);
  assert.match(rules, /match \/customers\/\{customerId\}[\s\S]*incoming\(\)\.ordersCount == existing\(\)\.ordersCount[\s\S]*incoming\(\)\.totalSpent == existing\(\)\.totalSpent/);

  // AuditLogs: restricted to org staff/admin with strict actorId & actorRole binding
  assert.match(rules, /match \/auditLogs\/\{logId\}[\s\S]*isOrgStaffOrAdmin\(orgId\)[\s\S]*isValidAuditLogCreate\(incoming\(\), orgId, logId\)/);
  assert.match(rules, /data\.actorId == request\.auth\.uid/);

  // Organizations: create strictly platform_admin; org manager update only when active and status/managerId frozen
  assert.match(rules, /match \/organizations\/\{orgId\}[\s\S]*allow create:\s*if\s+isPlatformAdmin\(\)/);
  assert.match(rules, /isOrgManager\(orgId\)[\s\S]*existing\(\)\.status == 'active'[\s\S]*incoming\(\)\.status == existing\(\)\.status[\s\S]*incoming\(\)\.managerId == existing\(\)\.managerId/);
});

test('9. Invitations fix: no .lower() on resource.data and timestamp expiry enforced', () => {
  assert.doesNotMatch(rules, /existing\(\)\.invitedEmail\.lower\(\)/);
  assert.doesNotMatch(rules, /\.data\.invitedEmail\.lower\(\)/);
  assert.match(rules, /data\.invitedEmail == data\.invitedEmail\.lower\(\)/);
  assert.match(rules, /expiresAt is timestamp && .*expiresAt > request\.time/);
  assert.match(rules, /getAfter\(\/databases\/\$\(database\)\/documents\/users\/\$\(request\.auth\.uid\)\)\.data\.claimedInviteId == inviteId/);
});

test('10. BranchOverrides & Suspended org isolation & Google-only customer policy enforced', () => {
  // branchOverrides delete uses existing().branchId, NOT incoming().branchId
  const branchOverrideBlock = rules.slice(
    rules.indexOf('match /branchOverrides/{overrideId}'),
    rules.indexOf('match /offers/{offerId}')
  );
  assert.match(branchOverrideBlock, /allow create:[\s\S]*employeeAssignedToBranch\(orgId, incoming\(\)\.branchId\)/);
  assert.match(branchOverrideBlock, /allow update:[\s\S]*employeeAssignedToBranch\(orgId, existing\(\)\.branchId\)/);
  assert.match(branchOverrideBlock, /allow delete:[\s\S]*employeeAssignedToBranch\(orgId, existing\(\)\.branchId\)/);
  assert.doesNotMatch(branchOverrideBlock, /allow delete:[\s\S]*incoming\(\)/);

  // Public subcollections gate reads on isOrgActive(orgId)
  assert.match(rules, /match \/products\/\{productId\}[\s\S]*allow get:[\s\S]*isOrgActive\(orgId\)/);
  assert.match(rules, /match \/branches\/\{branchId\}[\s\S]*allow get:[\s\S]*isOrgActive\(orgId\)/);

  // Customer order creation & CRM require Google sign-in provider while preserving staff password login
  assert.match(rules, /function isGoogleSignIn\(\)/);
  assert.match(rules, /match \/orders\/\{orderId\}[\s\S]*allow create:[\s\S]*isGoogleSignIn\(\)/);
  assert.match(rules, /match \/customers\/\{customerId\}[\s\S]*allow create:[\s\S]*isGoogleSignIn\(\)/);
});

test('11. Orders enforce arithmetic consistency & org/branch state while documenting server-side re-pricing boundary', () => {
  assert.match(rules, /approxEqual\(data\.grandTotal, data\.subtotal - data\.discountTotal \+ data\.deliveryFee\)/);
  assert.match(rules, /data\.discountTotal >= 0 && data\.discountTotal <= data\.subtotal/);
  assert.match(rules, /data\.status == 'new'/);
  assert.match(rules, /data\.paymentStatus in \['unpaid_cod', 'pending_gateway'\]/);
  assert.match(rules, /!\(existing\(\)\.status in \['completed', 'cancelled'\]\)/);

  // Pricing engine test + architectural verification of client-tampering limit
  const branch: Branch = {
    id: 'br_1',
    orgId: 'org_a',
    name: 'Main Branch',
    address: 'Riyadh',
    phone: '0500000001',
    workingHours: '09:00-23:00',
    status: 'open',
    supportsPickup: true,
    supportsDelivery: true,
    deliveryFee: 12,
    createdAt: '2026-01-01T00:00:00Z',
  };
  const products: Product[] = [
    {
      id: 'prd_1',
      orgId: 'org_a',
      name: 'Signature Burger',
      description: '',
      imageDataUrl: null,
      basePrice: 40,
      categoryId: 'cat_1',
      isAvailable: true,
      isVisibleInStore: true,
      optionGroupIds: [],
      addonGroupIds: [],
      createdAt: '2026-01-01T00:00:00Z',
    },
  ];
  const offers: Offer[] = [
    {
      id: 'ofr_1',
      orgId: 'org_a',
      title: '25% Off',
      description: '',
      discountType: 'percentage',
      discountValue: 25,
      scopeType: 'all_products',
      productIds: [],
      branchIds: [],
      startDate: '2025-01-01',
      endDate: '2028-01-01',
      isActive: true,
      createdAt: '2026-01-01T00:00:00Z',
    },
  ];

  const priced = verifyAndBuildOrderPricing({
    orgId: 'org_a',
    branch,
    fulfillmentType: 'delivery',
    cartItems: [{ productId: 'prd_1', quantity: 2, selectedOptionChoices: {}, selectedAddonIds: {} }],
    products,
    optionGroups: [],
    addonGroups: [],
    overrides: [],
    offers,
  });

  // Authoritative client-side engine pricing: 2 * 40 = 80 subtotal, 20 discount, 12 delivery => 72 grandTotal
  assert.equal(priced.subtotal, 80);
  assert.equal(priced.discountTotal, 20);
  assert.equal(priced.deliveryFee, 12);
  assert.equal(priced.grandTotal, 72);

  // Explicitly acknowledge remaining architectural boundary:
  // If an attacker crafts a direct Firestore write bypassing the UI with forged item unitBasePrice=1,
  // subtotal=2, discountTotal=0, deliveryFee=12, grandTotal=14, it satisfies arithmetic consistency
  // because Firestore Rules cannot iterate dynamic items[] to cross-check products/offers.
  assert.match(rules, /CANNOT iterate dynamic items\[\] arrays to re-price/);
});

test('12. firebaseClient does not eagerly probe unprovisioned Firestore or emit startup console.error', () => {
  const clientSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/firebaseClient.ts'), 'utf8');
  assert.doesNotMatch(clientSrc, /void\s+testFirestoreConnection\s*\(/);
  const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.match(indexHtml, /rel="icon"/);
});
