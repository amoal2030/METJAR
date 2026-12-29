import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { Timestamp } from 'firebase/firestore';
import {
  accountFromFirestore,
  addonGroupFromFirestore,
  addonGroupToFirestore,
  branchOverrideFromFirestore,
  branchOverrideToFirestore,
  branchToFirestore,
  categoryToFirestore,
  customerFromFirestore,
  invitationFromFirestore,
  isPlatformAdminInvitation,
  orderFromFirestore,
  organizationCreationWrites,
  organizationFromFirestore,
  organizationSlugIndexToFirestore,
  offerFromFirestore,
  offerToFirestore,
  optionGroupFromFirestore,
  optionGroupToFirestore,
  organizationToFirestore,
  productToFirestore,
  resolveOrganizationManager,
  storeFromFirestore,
  storeProfileSavePlan,
  storeSlugIndexToFirestore,
  storeToFirestore,
  summarizeOrganizationDetail,
} from '../services/firestoreDataService';
import { slugify } from '../utils/i18n';
import type {
  Branch,
  OrgAccount,
  RoleInvitation,
  BranchProductOverride,
  Category,
  Offer,
  Organization,
  Product,
  ProductAddonGroup,
  ProductOptionGroup,
  StoreProfile,
  CustomerRecord,
  Order,
} from '../types/metjar';

const org: Organization = {
  id: 'org_1',
  name: 'مؤسسة تجريبية',
  slug: 'demo',
  status: 'active',
  businessType: 'مطعم',
  createdAt: '2026-12-19T10:00:00.000Z',
  managerId: 'inv_1',
  currency: 'SAR',
  defaultDeliveryFee: 15,
  taxPercent: 15,
};

const store: StoreProfile = {
  id: 'str_1',
  orgId: 'org_1',
  name: 'متجر تجريبي',
  slug: 'demo',
  description: '',
  logoDataUrl: null,
  palette: {
    primary: '#171512',
    secondary: '#C9A227',
    accent: '#C9A227',
    surface: '#FAF7F0',
    acceptedFromLogo: false,
  },
  suggestedPalettes: [],
  activeSuggestionIndex: 0,
  moyasarStatus: 'ready',
  updatedAt: '2026-12-19T10:00:00.000Z',
};

const branch: Branch = {
  id: 'br_1',
  orgId: 'org_1',
  name: 'الفرع الرئيسي',
  address: 'الرياض',
  phone: '0500000000',
  workingHours: '9-23',
  status: 'open',
  supportsPickup: true,
  supportsDelivery: true,
  deliveryFee: 15,
  createdAt: '2026-12-19T10:00:00.000Z',
};

const category: Category = {
  id: 'cat_1',
  orgId: 'org_1',
  name: 'رئيسي',
  description: '',
  sortOrder: 1,
  isVisible: true,
  createdAt: '2026-12-19T10:00:00.000Z',
};

const product: Product = {
  id: 'prd_1',
  orgId: 'org_1',
  name: 'منتج',
  description: '',
  imageDataUrl: null,
  basePrice: 25,
  categoryId: 'cat_1',
  isAvailable: true,
  isVisibleInStore: true,
  optionGroupIds: [],
  addonGroupIds: [],
  createdAt: '2026-12-19T10:00:00.000Z',
};

const keys = (o: Record<string, unknown>) => Object.keys(o).sort();

test('organization serializer matches rules hasOnly key set (create & update)', () => {
  assert.deepEqual(keys(organizationToFirestore(org, 'create')), [
    'businessType', 'createdAt', 'currency', 'defaultDeliveryFee', 'id',
    'managerId', 'name', 'slug', 'status', 'taxPercent',
  ]);
  const update = organizationToFirestore(org, 'update');
  assert.deepEqual(keys(update), [
    'businessType', 'createdAt', 'currency', 'defaultDeliveryFee', 'id',
    'managerId', 'name', 'slug', 'status', 'taxPercent', 'updatedAt',
  ]);
  // createdAt must round-trip as the identical Timestamp on update.
  assert.ok(update.createdAt instanceof Timestamp);
  assert.equal(
    (update.createdAt as Timestamp).toDate().toISOString(),
    org.createdAt
  );
});

test('store serializer coerces moyasar ready -> not_configured (rules reject ready)', () => {
  const data = storeToFirestore(store);
  assert.equal(data.moyasarStatus, 'not_configured');
  assert.deepEqual(keys(data), [
    'activeSuggestionIndex', 'description', 'id', 'logoDataUrl', 'moyasarStatus',
    'name', 'orgId', 'palette', 'slug', 'suggestedPalettes', 'updatedAt',
  ]);
  // Optional label omitted entirely when unset (undefined would break rules shape).
  assert.equal('moyasarAccountLabel' in data, false);
});

test('branch/category/product serializers match rules hasOnly key sets', () => {
  assert.deepEqual(keys(branchToFirestore(branch)), [
    'address', 'createdAt', 'deliveryFee', 'id', 'name', 'orgId', 'phone',
    'status', 'supportsDelivery', 'supportsPickup', 'workingHours',
  ]);
  assert.deepEqual(keys(categoryToFirestore(category)), [
    'createdAt', 'description', 'id', 'isVisible', 'name', 'orgId', 'sortOrder',
  ]);
  assert.deepEqual(keys(productToFirestore(product)), [
    'addonGroupIds', 'basePrice', 'categoryId', 'createdAt', 'description',
    'id', 'imageDataUrl', 'isAvailable', 'isVisibleInStore', 'name',
    'optionGroupIds', 'orgId',
  ]);
});

test('converters normalize Timestamp createdAt and spec palette defaults', () => {
  const converted = organizationFromFirestore('org_1', {
    ...org,
    createdAt: Timestamp.fromDate(new Date(org.createdAt)),
  });
  assert.equal(converted.createdAt, org.createdAt);

  const convertedStore = storeFromFirestore('str_1', 'org_1', {
    name: 'x', slug: 'x', moyasarStatus: 'ready',
  });
  assert.equal(convertedStore.moyasarStatus, 'not_configured');
  assert.equal(convertedStore.palette.primary, '#171512');
  assert.equal(convertedStore.palette.secondary, '#8A6508');
  assert.equal(convertedStore.palette.accent, '#C9A227');
  assert.equal(convertedStore.palette.surface, '#FAF7F0');
});

test('organization creation plan writes org, store and both slug indexes atomically', () => {
  const writes = organizationCreationWrites(org, store);
  assert.deepEqual(
    writes.map((w) => w.path.join('/')),
    [
      'organizations/org_1',
      'organizations/org_1/stores/str_1',
      'storeSlugs/demo',
      'organizationSlugs/demo',
    ]
  );
  // Slug index docs point back at the exact org/store they were created with.
  const storeIndex = writes[2].data;
  assert.equal(storeIndex.slug, 'demo');
  assert.equal(storeIndex.organizationId, 'org_1');
  assert.equal(storeIndex.storeId, 'str_1');
  assert.deepEqual(keys(storeIndex), ['organizationId', 'slug', 'storeId', 'updatedAt']);
  assert.deepEqual(keys(writes[3].data), ['organizationId', 'slug', 'storeId', 'updatedAt']);
  assert.deepEqual(keys(storeSlugIndexToFirestore(store)), [
    'organizationId', 'slug', 'storeId', 'updatedAt',
  ]);
  assert.deepEqual(keys(organizationSlugIndexToFirestore(org, store)), [
    'organizationId', 'slug', 'storeId', 'updatedAt',
  ]);
});

test('store profile save keeps slug index in sync and backfills it', () => {
  // No slug change: store + both index docs are written (backfill), the
  // organization document itself is not rewritten, nothing is deleted.
  const same = storeProfileSavePlan(store, org, 'demo');
  assert.deepEqual(
    same.writes.map((w) => w.path.join('/')),
    ['organizations/org_1/stores/str_1', 'storeSlugs/demo', 'organizationSlugs/demo']
  );
  assert.deepEqual(same.deletes, []);

  // Slug change: new index docs created, old ones deleted, org doc updated,
  // all in one batch so the public link never points at a stale slug.
  const renamedStore = { ...store, slug: 'demo-new' };
  const renamedOrg = { ...org, slug: 'demo-new' };
  const renamed = storeProfileSavePlan(renamedStore, renamedOrg, 'demo', true);
  assert.deepEqual(
    renamed.writes.map((w) => w.path.join('/')),
    [
      'organizations/org_1/stores/str_1',
      'storeSlugs/demo-new',
      'organizations/org_1',
      'organizationSlugs/demo-new',
    ]
  );
  assert.deepEqual(
    renamed.deletes.map((p) => p.join('/')),
    ['storeSlugs/demo', 'organizationSlugs/demo']
  );
});

test('slugify produces Firestore-id-safe slugs', () => {
  assert.equal(slugify('Borost Store!'), 'borost-store');
  assert.equal(slugify('  METJAR--Test  '), 'metjar-test');
  // Arabic-only names cannot be slug index document ids; they fall back
  // to a generated Latin slug instead of producing an unwritable link.
  assert.match(slugify('برستد مشوار'), /^store-[a-z0-9]+$/);
  assert.match(slugify('أ'), /^store-[a-z0-9]+$/);
});

test('missing organization is a recoverable state with exit options', () => {
  const orgDashboard = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/org/OrgDashboard.tsx'),
    'utf8'
  );
  assert.ok(orgDashboard.includes('onExitToLanding'), 'recovery must offer return to landing/gates');
  assert.ok(orgDashboard.includes('logout()'), 'recovery must offer sign-out');
  assert.ok(orgDashboard.includes('window.location.reload()'), 'recovery must offer retry');

  const app = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.ok(app.includes('showLanding'), 'app must be able to show landing for a signed-in org account');
  assert.ok(app.includes('onExitToLanding'), 'app must pass the exit callback to OrgDashboard');
});

test('invitation acceptance ensures the user profile document exists first', () => {
  const auth = fs.readFileSync(
    path.resolve(process.cwd(), 'src/services/authService.ts'),
    'utf8'
  );
  const acceptIdx = auth.indexOf('export async function acceptRoleInvitation');
  const ensureIdx = auth.indexOf('await ensureUserProfile(user)', acceptIdx);
  const batchIdx = auth.indexOf('writeBatch(services.db)', acceptIdx);
  assert.ok(ensureIdx > acceptIdx, 'accept must ensure users/{uid} exists');
  assert.ok(batchIdx > ensureIdx, 'profile must exist before the atomic claim batch');
  // Legacy profile docs are normalized in the same batch: the five legacy
  // fields are deleted while name/branchIds/isActive are set from the invite.
  const acceptBlock = auth.slice(acceptIdx);
  for (const field of ['branchId', 'displayName', 'emailVerified', 'lastLoginAt', 'status']) {
    assert.ok(
      acceptBlock.includes(`${field}: deleteField()`),
      `claim batch must delete legacy field ${field}`
    );
  }
});

test('storefront resolves shared slug links through the slug index', () => {
  const storefront = fs.readFileSync(
    path.resolve(process.cwd(), 'src/pages/storefront/CustomerStorefront.tsx'),
    'utf8'
  );
  assert.ok(storefront.includes('fetchStorefrontBySlug(storeSlug)'));
});

test('organization creation writes org+store before the manager invitation', () => {
  const ctx = fs.readFileSync(
    path.resolve(process.cwd(), 'src/contexts/PlatformContext.tsx'),
    'utf8'
  );
  const createIdx = ctx.indexOf('await createOrganizationWithStore(org, store)');
  const inviteIdx = ctx.indexOf('await createFirestoreInvitation({', createIdx);
  assert.ok(createIdx > -1, 'org+store batch write must exist');
  assert.ok(inviteIdx > createIdx, 'invitation must be created after org+store commit');
});

const optionGroup: ProductOptionGroup = {
  id: 'opt_1',
  orgId: 'org_1',
  name: 'الصوصات',
  required: true,
  minSelect: 1,
  maxSelect: 2,
  choices: [
    { id: 'c1', label: 'ثوم', priceDelta: 2.126 },
    { id: 'c2', label: 'صغير', priceDelta: -5 },
  ],
};

const addonGroup: ProductAddonGroup = {
  id: 'add_1',
  orgId: 'org_1',
  name: 'إضافات',
  minSelect: 1,
  maxSelect: 0,
  items: [{ id: 'a1', label: 'بطاطس', price: 8 }],
};

const branchOverride: BranchProductOverride = {
  id: 'br_1__prd_1',
  orgId: 'org_1',
  branchId: 'br_1',
  productId: 'prd_1',
  isAvailable: true,
  customPrice: 30.126,
  updatedAt: '2026-12-19T10:00:00.000Z',
};

const offer: Offer = {
  id: 'ofr_1',
  orgId: 'org_1',
  title: 'خصم 25%',
  description: '',
  discountType: 'percentage',
  discountValue: 25,
  discountScope: 'base_and_options',
  scopeType: 'all_products',
  productIds: [],
  branchIds: [],
  startDate: '2026-01-01',
  endDate: '2027-01-01',
  isActive: true,
  createdAt: '2026-12-19T10:00:00.000Z',
};

test('catalog serializers match rules hasOnly key sets and round money', () => {
  assert.deepEqual(keys(optionGroupToFirestore(optionGroup)), [
    'choices', 'id', 'maxSelect', 'minSelect', 'name', 'orgId', 'required',
  ]);
  assert.deepEqual(keys(addonGroupToFirestore(addonGroup)), [
    'id', 'items', 'maxSelect', 'minSelect', 'name', 'orgId',
  ]);
  assert.deepEqual(keys(branchOverrideToFirestore(branchOverride)), [
    'branchId', 'customPrice', 'id', 'isAvailable', 'orgId', 'productId', 'updatedAt',
  ]);
  assert.deepEqual(keys(offerToFirestore(offer)), [
    'branchIds', 'createdAt', 'description', 'discountScope', 'discountType',
    'discountValue', 'endDate', 'id', 'isActive', 'orgId', 'productIds',
    'scopeType', 'startDate', 'title',
  ]);
  const optData = optionGroupToFirestore(optionGroup);
  assert.equal((optData.choices as Array<{ priceDelta: number }>)[0].priceDelta, 2.13);
  assert.equal(branchOverrideToFirestore(branchOverride).customPrice, 30.13);
  assert.equal(
    branchOverrideToFirestore({ ...branchOverride, customPrice: null }).customPrice,
    null
  );
});

test('catalog serializers validate bounds and prices instead of writing junk', () => {
  // min > max, min > available choices, empty choice list.
  assert.throws(
    () => optionGroupToFirestore({ ...optionGroup, minSelect: 2, maxSelect: 1 }),
    /الحد الأدنى/
  );
  assert.throws(
    () => optionGroupToFirestore({ ...optionGroup, minSelect: 3, maxSelect: 0 }),
    /أكبر من عدد العناصر/
  );
  assert.throws(() => optionGroupToFirestore({ ...optionGroup, choices: [] }), /1 إلى 50/);
  assert.throws(() => addonGroupToFirestore({ ...addonGroup, items: [] }), /1 إلى 50/);
  assert.throws(
    () => addonGroupToFirestore({ ...addonGroup, minSelect: 2, maxSelect: 1 }),
    /الحد الأدنى/
  );
  // Negative add-on price / override price / oversized prices rejected;
  // a negative priceDelta within bounds is allowed (smaller size).
  assert.throws(
    () =>
      addonGroupToFirestore({
        ...addonGroup,
        items: [{ id: 'a1', label: 'x', price: -1 }],
      }),
    /بين 0 و/
  );
  assert.throws(
    () => branchOverrideToFirestore({ ...branchOverride, customPrice: -5 }),
    /بين 0 و/
  );
  assert.throws(
    () => offerToFirestore({ ...offer, discountValue: 101 }),
    /لا يمكن أن تتجاوز 100/
  );
  assert.throws(
    () => productToFirestore({ ...product, basePrice: 1_000_001 }),
    /بين 0 و/
  );
  assert.doesNotThrow(() => optionGroupToFirestore(optionGroup));
});

test('legacy catalog documents get backward-compatible defaults on read', () => {
  // Option group without minSelect/maxSelect: required -> 1..1.
  const legacyRequired = optionGroupFromFirestore('opt_old', 'org_1', {
    name: 'الحجم',
    required: true,
    choices: [{ id: 'c1', label: 'كبير', priceDelta: 5 }],
  });
  assert.equal(legacyRequired.minSelect, 1);
  assert.equal(legacyRequired.maxSelect, 1);
  assert.equal(legacyRequired.required, true);

  const legacyOptional = optionGroupFromFirestore('opt_old2', 'org_1', {
    name: 'إضافة',
    required: false,
    choices: [{ id: 'c1', label: 'x', priceDelta: 0 }],
  });
  assert.equal(legacyOptional.minSelect, 0);
  assert.equal(legacyOptional.maxSelect, 1);

  // Add-on group without minSelect: no minimum.
  const legacyAddon = addonGroupFromFirestore('add_old', 'org_1', {
    name: 'إضافات',
    maxSelect: 2,
    items: [{ id: 'a1', label: 'بطاطس', price: 8 }],
  });
  assert.equal(legacyAddon.minSelect, 0);
  assert.equal(legacyAddon.maxSelect, 2);

  // Offer without discountScope: base price only.
  const legacyOffer = offerFromFirestore('ofr_old', 'org_1', {
    title: 'قديم',
    discountType: 'fixed',
    discountValue: 5,
    scopeType: 'all_products',
    isActive: true,
  });
  assert.equal(legacyOffer.discountScope, 'base_only');

  // New fields round-trip through converter + serializer.
  const roundTripped = optionGroupFromFirestore(
    'opt_1',
    'org_1',
    optionGroupToFirestore(optionGroup)
  );
  assert.equal(roundTripped.minSelect, 1);
  assert.equal(roundTripped.maxSelect, 2);
  const roundTrippedOffer = offerFromFirestore('ofr_1', 'org_1', offerToFirestore(offer));
  assert.equal(roundTrippedOffer.discountScope, 'base_and_options');
  const roundTrippedOverride = branchOverrideFromFirestore(
    'br_1__prd_1',
    'org_1',
    branchOverrideToFirestore(branchOverride)
  );
  assert.equal(roundTrippedOverride.customPrice, 30.13);
});

test('platform-admin oversight converters read real accounts, invitations and orders', () => {
  const account = accountFromFirestore('uid_mgr', {
    name: 'مدير المؤسسة',
    email: 'manager@example.com',
    role: 'organization_manager',
    organizationId: 'org_1',
    branchIds: [],
    permissions: [],
    isActive: true,
    createdAt: Timestamp.fromDate(new Date('2026-12-19T10:00:00.000Z')),
  });
  assert.equal(account.orgId, 'org_1');
  assert.equal(account.role, 'organization_manager');

  const pending = invitationFromFirestore('inv_1', {
    organizationId: 'org_1',
    organizationName: 'مؤسسة تجريبية',
    invitedEmail: 'manager@example.com',
    invitedName: 'مدير المؤسسة',
    targetRole: 'organization_manager',
    branchIds: [],
    permissions: [],
    status: 'pending',
    createdByUid: 'uid_admin',
    createdByName: 'Platform Admin',
    createdAt: Timestamp.fromDate(new Date('2026-12-19T10:00:00.000Z')),
    expiresAt: Timestamp.fromMillis(Date.now() + 24 * 60 * 60 * 1000),
  });
  assert.equal(pending.status, 'pending');

  const expired = invitationFromFirestore('inv_old', {
    ...pending,
    status: 'pending',
    createdAt: Timestamp.fromDate(new Date('2026-12-01T10:00:00.000Z')),
    expiresAt: Timestamp.fromDate(new Date('2026-12-08T10:00:00.000Z')),
  });
  assert.equal(expired.status, 'expired');

  const order = orderFromFirestore('ord_1', 'org_1', {
    orderNumber: 'MJ-1001',
    branchId: 'br_1',
    branchName: 'الفرع الرئيسي',
    customerUid: 'uid_customer',
    customerName: 'عميل',
    customerPhone: '0500000000',
    fulfillmentType: 'pickup',
    items: [],
    subtotal: 25,
    discountTotal: 0,
    deliveryFee: 0,
    grandTotal: 25,
    status: 'new',
    paymentStatus: 'unpaid_cod',
    paymentMethod: 'cash_on_delivery',
    createdAt: Timestamp.fromDate(new Date('2026-12-19T10:00:00.000Z')),
    updatedAt: Timestamp.fromDate(new Date('2026-12-19T10:00:00.000Z')),
    timeline: [],
  });
  assert.equal(order.orgId, 'org_1');
  assert.equal(order.grandTotal, 25);
});

test('resolveOrganizationManager prefers activated account, then invitation, never platform admin', () => {
  const managerAccount: OrgAccount = {
    id: 'uid_mgr',
    orgId: 'org_1',
    name: 'مدير المؤسسة',
    email: 'manager@example.com',
    role: 'organization_manager',
    branchIds: [],
    permissions: [],
    providerIds: ['google.com'],
    isActive: true,
    createdAt: '2026-12-19T10:00:00.000Z',
  };
  const invite: RoleInvitation = {
    id: 'inv_1',
    organizationId: 'org_1',
    organizationName: 'مؤسسة تجريبية',
    invitedEmail: 'manager@example.com',
    invitedName: 'مدير المؤسسة',
    targetRole: 'organization_manager',
    branchIds: [],
    permissions: [],
    status: 'pending',
    createdByUid: 'uid_admin',
    createdByName: 'Platform Admin',
    createdAt: '2026-12-19T10:00:00.000Z',
    expiresAt: '2026-12-26T10:00:00.000Z',
  };

  // managerId points at the pending invitation, but an activated account exists.
  assert.deepEqual(
    resolveOrganizationManager({ id: 'org_1', managerId: 'inv_1' }, [managerAccount], [invite]).kind,
    'account'
  );
  // No account yet: the pending invitation is the manager link.
  const byInvite = resolveOrganizationManager({ id: 'org_1', managerId: 'inv_1' }, [], [invite]);
  assert.equal(byInvite.kind, 'invitation');
  // A platform-admin uid in managerId never becomes the org manager.
  const adminAccount: OrgAccount = {
    ...managerAccount,
    id: 'uid_admin',
    orgId: null,
    role: 'platform_admin',
    email: 'amoal2030@gmail.com',
  };
  assert.equal(
    resolveOrganizationManager({ id: 'org_1', managerId: 'uid_admin' }, [adminAccount], []).kind,
    'none'
  );
  assert.equal(resolveOrganizationManager({ id: 'org_2', managerId: '' }, [], []).kind, 'none');
});

test('a manager invitation addressed to the platform admin is invalid, never pending manager', () => {
  const adminInvite: RoleInvitation = {
    id: 'inv_admin',
    organizationId: 'org_1',
    organizationName: 'مؤسسة طعمية جاد',
    invitedEmail: 'Amoal2030@Gmail.com',
    invitedName: 'محمد فؤاد',
    targetRole: 'organization_manager',
    branchIds: [],
    permissions: [],
    status: 'pending',
    createdByUid: 'uid_admin',
    createdByName: 'Platform Admin',
    createdAt: '2026-12-19T10:00:00.000Z',
    expiresAt: '2026-12-26T10:00:00.000Z',
  };
  assert.equal(isPlatformAdminInvitation(adminInvite, ['amoal2030@gmail.com']), true);
  assert.equal(isPlatformAdminInvitation(adminInvite, ['manager@example.com']), false);

  // Only the legacy admin-addressed invitation exists: it resolves as
  // invalid (revoke + invite another email), never as a pending manager.
  const link = resolveOrganizationManager(
    { id: 'org_1', managerId: 'inv_admin' },
    [],
    [adminInvite],
    ['amoal2030@gmail.com']
  );
  assert.equal(link.kind, 'invalid_invitation');

  // A later valid invitation wins over the invalid legacy one.
  const validInvite: RoleInvitation = {
    ...adminInvite,
    id: 'inv_valid',
    invitedEmail: 'manager@example.com',
    invitedName: 'مدير المؤسسة',
    createdAt: '2026-12-19T11:00:00.000Z',
  };
  const preferred = resolveOrganizationManager(
    { id: 'org_1', managerId: 'inv_admin' },
    [],
    [adminInvite, validInvite],
    ['amoal2030@gmail.com']
  );
  assert.equal(preferred.kind, 'invitation');
  if (preferred.kind === 'invitation') assert.equal(preferred.invitation.id, 'inv_valid');

  // Platform-admin emails are also derived from account records.
  const adminAccount: OrgAccount = {
    id: 'uid_admin',
    orgId: null,
    name: 'محمد فؤاد',
    email: 'amoal2030@gmail.com',
    role: 'platform_admin',
    branchIds: [],
    permissions: [],
    providerIds: ['google.com'],
    isActive: true,
    createdAt: '2026-12-19T10:00:00.000Z',
  };
  assert.equal(
    resolveOrganizationManager({ id: 'org_1', managerId: 'inv_admin' }, [adminAccount], [adminInvite]).kind,
    'invalid_invitation'
  );
});

test('index.html boots with a branded splash and stale-bundle watchdog, never a blank page', () => {
  const html = fs.readFileSync(path.join(process.cwd(), 'index.html'), 'utf8');
  assert.match(html, /id="metjar-boot"/);
  assert.match(html, /جاري تحميل موقعي الإلكتروني/);
  assert.match(html, /metjarBooted/);
  assert.match(html, /تأخر تحميل المنصة/);
  const main = fs.readFileSync(path.join(process.cwd(), 'src/main.tsx'), 'utf8');
  assert.match(main, /dataset\.metjarBooted = 'true'/);
  const app = fs.readFileSync(path.join(process.cwd(), 'src/App.tsx'), 'utf8');
  assert.match(app, /تأخر التحقق من جلسة المصادقة/);
});

test('organization detail summary counts staff, branches, customers and branch availability exactly', () => {
  const branch = (id: string, status: Branch['status']): Branch => ({
    id, orgId: 'org_1', name: id, address: 'الدمام', phone: '', workingHours: '9-23',
    status, supportsPickup: true, supportsDelivery: true, deliveryFee: 10,
    createdAt: '2026-12-19T10:00:00.000Z',
  });
  const product = (id: string, isAvailable: boolean, isVisibleInStore: boolean): Product => ({
    id, orgId: 'org_1', name: id, description: '', imageDataUrl: null, basePrice: 25,
    categoryId: 'cat_1', isAvailable, isVisibleInStore, optionGroupIds: [], addonGroupIds: [],
    createdAt: '2026-12-19T10:00:00.000Z',
  });
  const account = (id: string, role: OrgAccount['role'], isActive: boolean): OrgAccount => ({
    id, orgId: 'org_1', name: id, email: `${id}@example.com`, role,
    branchIds: role === 'employee' ? ['br_1'] : [], permissions: [], providerIds: [],
    isActive, createdAt: '2026-12-19T10:00:00.000Z',
  });
  const summary = summarizeOrganizationDetail({
    orgId: 'org_1',
    branches: [branch('br_1', 'open'), branch('br_2', 'closed')],
    products: [product('p1', true, true), product('p2', true, true), product('p3', false, true), product('p4', true, false)],
    categories: [
      { id: 'cat_1', orgId: 'org_1', name: 'أ', description: '', sortOrder: 1, isVisible: true, createdAt: '' },
      { id: 'cat_2', orgId: 'org_1', name: 'ب', description: '', sortOrder: 2, isVisible: false, createdAt: '' },
    ] as Category[],
    orders: [
      { id: 'o1', orgId: 'org_1', branchId: 'br_1' },
      { id: 'o2', orgId: 'org_1', branchId: 'br_1' },
      { id: 'o3', orgId: 'org_2', branchId: 'br_1' },
    ] as Order[],
    customers: [
      { id: 'c1', orgId: 'org_1' }, { id: 'c2', orgId: 'org_2' },
    ] as CustomerRecord[],
    accounts: [
      account('mgr', 'organization_manager', true),
      account('emp1', 'employee', true),
      account('emp2', 'employee', false),
      // A platform-admin record linked to the org must never count as staff.
      account('admin', 'platform_admin', true),
    ],
    invitations: [
      { id: 'i1', organizationId: 'org_1', status: 'pending' },
      { id: 'i2', organizationId: 'org_1', status: 'revoked' },
    ] as RoleInvitation[],
    branchOverrides: [
      { id: 'ov1', orgId: 'org_1', branchId: 'br_1', productId: 'p2', isAvailable: false, customPrice: null, updatedAt: '' },
    ] as BranchProductOverride[],
  });
  assert.equal(summary.branches, 2);
  assert.equal(summary.openBranches, 1);
  assert.equal(summary.products, 4);
  assert.equal(summary.visibleProducts, 3);
  assert.equal(summary.categories, 2);
  assert.equal(summary.visibleCategories, 1);
  assert.equal(summary.orders, 2);
  assert.equal(summary.customers, 1);
  assert.equal(summary.staffAccounts, 3);
  assert.equal(summary.managerAccounts, 1);
  assert.equal(summary.employeeAccounts, 2);
  assert.equal(summary.activeStaff, 2);
  assert.equal(summary.pendingInvitations, 1);
  // br_1: p1 only (p2 disabled by override, p3 unavailable, p4 hidden); br_2: p1+p2.
  assert.equal(summary.branchAvailableProducts.br_1, 1);
  assert.equal(summary.branchAvailableProducts.br_2, 2);
  assert.equal(summary.branchOrders.br_1, 2);
  assert.equal(summary.branchOrders.br_2, 0);
});

test('customer converter and platform-admin rename rule widening', () => {
  const customer = customerFromFirestore('cust_1', 'org_1', {
    uid: 'uid_1', name: 'عميل', phone: '05', lastAddress: 'الدمام',
    ordersCount: 3, totalSpent: 120.5, lastOrderAt: Timestamp.fromDate(new Date('2026-12-19T10:00:00.000Z')),
  });
  assert.equal(customer.orgId, 'org_1');
  assert.equal(customer.ordersCount, 3);
  assert.equal(customer.totalSpent, 120.5);

  const rules = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8');
  // Platform admin may rename manager/employee accounts, never platform admins.
  assert.match(rules, /hasOnly\(\['name', 'isActive', 'updatedAt'\]\)/);
  assert.match(rules, /!hasActivePlatformAdminRecord\(uid\) &&\s+existing\(\)\.role in \['organization_manager', 'employee'\]/);

  const detail = fs.readFileSync(
    path.join(process.cwd(), 'src/pages/platform/OrganizationDetail.tsx'),
    'utf8'
  );
  assert.match(detail, /تحرير بيانات المؤسسة/);
  assert.match(detail, /الموظفون المضافون/);
  assert.match(detail, /الفروع بالتفصيل/);
});

test('orderFromFirestore: pending serverTimestamp never flashes 1/1/1970', () => {
  const stamp = '2026-12-29T18:00:00.000Z';
  const pending = orderFromFirestore('ord_pending', 'org_1', {
    orderNumber: 'MJ-PEND1234',
    branchId: 'br_1', branchName: 'الفرع الرئيسي',
    customerUid: 'uid_customer', customerName: 'عميل', customerPhone: '0500000000',
    fulfillmentType: 'pickup', items: [],
    subtotal: 10, discountTotal: 0, deliveryFee: 0, grandTotal: 10,
    status: 'new', paymentStatus: 'unpaid_cod', paymentMethod: 'cash_on_delivery',
    createdAt: null, updatedAt: null,
    timeline: [{ status: 'new', timestamp: stamp, actorName: 'عميل', actorRole: 'customer', note: '' }],
  });
  assert.equal(pending.createdAt, stamp);
  assert.equal(pending.updatedAt, stamp);
});
