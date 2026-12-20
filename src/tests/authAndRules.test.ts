import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  assertCanAcceptRoleInvitation,
  canAcceptRoleInvitation,
  isEmailVerifiedForAccess,
  mapAuthErrorToArabic,
  isLoginMethodAllowedForPortal,
  isResolvedRoleAuthorizedForPortal,
  resolveEffectiveRole,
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

test('4. Cross-role portal boundaries reject mismatched roles, except platform admin precedence', () => {
  assert.equal(isResolvedRoleAuthorizedForPortal('organization_manager', 'employee'), false);
  assert.equal(isResolvedRoleAuthorizedForPortal('platform_admin', 'employee'), false);
  assert.equal(isResolvedRoleAuthorizedForPortal('platform_admin', 'organization_manager'), false);
  assert.equal(isResolvedRoleAuthorizedForPortal('employee', 'organization_manager'), false);

  assert.equal(isResolvedRoleAuthorizedForPortal('employee', 'employee'), true);
  assert.equal(isResolvedRoleAuthorizedForPortal('organization_manager', 'organization_manager'), true);
  assert.equal(isResolvedRoleAuthorizedForPortal('platform_admin', 'platform_admin'), true);

  // A platform admin signing in through any gate stays platform admin
  // (and lands on the platform-admin dashboard), never demoted to that
  // gate's role.
  for (const portal of ['customer', 'employee', 'organization_manager', 'platform_admin'] as const) {
    assert.equal(isResolvedRoleAuthorizedForPortal(portal, 'platform_admin'), true);
  }
});

test('4b. Active platform_admins record always wins over users.role and invitations', () => {
  // Whatever the profile document says, the effective role is platform_admin.
  for (const profileRole of ['customer', 'organization_manager', 'employee', 'platform_admin', undefined, null]) {
    assert.equal(
      resolveEffectiveRole({ hasActivePlatformAdminRecord: true, profileRole }),
      'platform_admin'
    );
  }
  // Without the record, a profile merely claiming platform_admin is not trusted.
  assert.equal(
    resolveEffectiveRole({ hasActivePlatformAdminRecord: false, profileRole: 'platform_admin' }),
    'customer'
  );
  assert.equal(
    resolveEffectiveRole({ hasActivePlatformAdminRecord: false, profileRole: 'organization_manager' }),
    'organization_manager'
  );

  // Accepting an organization/employee invitation is rejected clearly
  // for a platform admin, and allowed for everyone else.
  assert.equal(canAcceptRoleInvitation({ hasActivePlatformAdminRecord: true }), false);
  assert.equal(canAcceptRoleInvitation({ hasActivePlatformAdminRecord: false }), true);
  assert.throws(
    () => assertCanAcceptRoleInvitation({ hasActivePlatformAdminRecord: true }),
    /مدير منصة/
  );
  assert.doesNotThrow(() =>
    assertCanAcceptRoleInvitation({ hasActivePlatformAdminRecord: false })
  );

  // Rules mirror the model: org roles exclude platform admins, and both
  // sides of the invitation claim refuse a platform-admin account.
  assert.match(rules, /function hasActivePlatformAdminRecord\(uid\)/);
  assert.match(rules, /function isOrgManager\(orgId\) \{[\s\S]*?!isPlatformAdmin\(\)/);
  assert.match(rules, /function isOrgEmployee\(orgId\) \{[\s\S]*?!isPlatformAdmin\(\)/);
  assert.match(rules, /!hasActivePlatformAdminRecord\(uid\) &&\s*\n\s*isVerifiedUser\(\)/);
  assert.match(rules, /!hasActivePlatformAdminRecord\(request\.auth\.uid\) &&\s*\n\s*isStaffAuthProvider\(\)/);
});

test('4c. Refresh states carry black/white/gold identity; platform admin routes before org recovery', () => {
  const read = (rel: string) => fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
  const app = read('src/App.tsx');
  const orgDashboard = read('src/pages/org/OrgDashboard.tsx');
  const storefront = read('src/pages/storefront/CustomerStorefront.tsx');
  const brandState = read('src/components/common/BrandState.tsx');

  // The shared state screen is unmistakably the current identity.
  for (const token of ['#171512', '#C9A227', '#FAF7F0', 'مِتجار', 'METJAR', 'BrandMark']) {
    assert.ok(brandState.includes(token), `BrandState missing ${token}`);
  }
  // Loading, missing-organization recovery, and storefront
  // loading/unavailable all use it — no bare light page with a lone line.
  assert.match(app, /<BrandState\s+loading/);
  assert.match(orgDashboard, /<BrandState\s+tone="alert"/);
  assert.match(storefront, /<BrandState\s+loading/);
  assert.match(storefront, /<BrandState\s+tone="alert"/);

  // A refreshed platform-admin session reaches the platform dashboard
  // before any landing/org branch, so it never sees missing-org recovery.
  const adminRoute = app.indexOf("session?.role === 'platform_admin'");
  const landingRoute = app.indexOf('showLanding) {');
  const orgRoute = app.indexOf('<OrgDashboard');
  assert.ok(adminRoute > -1 && adminRoute < landingRoute && adminRoute < orgRoute);

  // Retired navy/blue/green brand palette must not return anywhere in src
  // (semantic emerald success accents remain allowed).
  const walk = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const full = path.join(dir, entry.name);
      return entry.isDirectory() ? walk(full) : [full];
    });
  const retired = /#0B1B32|#1764FF|#08C99B|#F5F8FF|\b(?:bg|text|border|ring|from|to|via)-(?:blue|sky|cyan|indigo|violet|purple|teal)-/i;
  for (const file of walk(path.resolve(process.cwd(), 'src'))) {
    if (file.includes(`${path.sep}tests${path.sep}`)) continue;
    assert.doesNotMatch(fs.readFileSync(file, 'utf8'), retired, `retired palette in ${file}`);
  }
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
    'match /storeSlugs/{slug}',
    'match /organizationSlugs/{slug}',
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
  assert.match(rules, /data\.paymentStatus == 'unpaid_cod'/);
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
      discountScope: 'base_only',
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
  assert.match(rules, /CANNOT/);
  assert.match(rules, /iterate dynamic items\[\] arrays to re-price/);
});

test('12. firebaseClient does not eagerly probe unprovisioned Firestore or emit startup console.error', () => {
  const clientSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/services/firebaseClient.ts'), 'utf8');
  assert.doesNotMatch(clientSrc, /void\s+testFirestoreConnection\s*\(/);
  const indexHtml = fs.readFileSync(path.resolve(process.cwd(), 'index.html'), 'utf8');
  assert.match(indexHtml, /rel="icon"/);
});


test('4d. Google-linked platform admin is not silently demoted by emailVerified flag', () => {
  // Account created with email/password (unverified) then linked to
  // Google: emailVerified stays false, but Google verified the address.
  assert.equal(
    isEmailVerifiedForAccess({ emailVerified: false, providerIds: ['password', 'google.com'] }),
    true
  );
  assert.equal(
    isEmailVerifiedForAccess({ emailVerified: false, providerIds: ['google.com'] }),
    true
  );
  // Password-only unverified accounts remain blocked.
  assert.equal(
    isEmailVerifiedForAccess({ emailVerified: false, providerIds: ['password'] }),
    false
  );
  assert.equal(
    isEmailVerifiedForAccess({ emailVerified: true, providerIds: ['password'] }),
    true
  );

  // Rules mirror the client gate.
  assert.match(
    rules,
    /function isVerifiedUser\(\) \{[\s\S]*?email_verified == true \|\|[\s\S]*?sign_in_provider == 'google\.com'/
  );

  // The resolver must throw a clear Arabic message instead of demoting
  // an unverified platform admin to customer, and must refresh the
  // profile/token after the Google popup before resolving the role.
  const authService = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/authService.ts'),
    'utf8'
  );
  assert.match(authService, /حسابك معتمد كمدير منصة، لكن بريدك غير مؤكد بعد/);
  assert.match(authService, /cred\.user\.reload\(\)/);
  assert.match(authService, /getIdToken\(true\)/);
  // Auth-state resolutions are sequence-guarded against stale overwrites.
  assert.match(authService, /let sequence = 0;/);
  assert.match(authService, /if \(current !== sequence\) return;/);
});

test('4e. Sign-in failures always surface a clear Arabic message', () => {
  assert.match(
    mapAuthErrorToArabic({ code: 'auth/popup-closed-by-user' }, 'fallback'),
    /أُغلقت نافذة تسجيل الدخول/
  );
  assert.match(
    mapAuthErrorToArabic({ code: 'auth/unauthorized-domain' }, 'fallback'),
    /غير مصرح به/
  );
  assert.match(
    mapAuthErrorToArabic(
      new Error(JSON.stringify({ error: 'FirebaseError: [code=permission-denied]: Missing or insufficient permissions.' })),
      'fallback'
    ),
    /رفضت قواعد Firestore/
  );
  // Our own Arabic messages pass through untouched.
  assert.equal(
    mapAuthErrorToArabic(new Error('حساب Google هذا غير معتمد كمدير منصة.'), 'fallback'),
    'حساب Google هذا غير معتمد كمدير منصة.'
  );
  // Unknown errors use the Arabic fallback, never raw English/JSON.
  assert.equal(mapAuthErrorToArabic(new Error('boom'), 'تعذر تسجيل الدخول.'), 'تعذر تسجيل الدخول.');
});
