import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  bannerFromFirestore,
  bannerToFirestore,
  computeCustomerStats,
  staffAccountUpdateToFirestore,
} from '../services/firestoreDataService';
import {
  createEmptyDatabaseState,
  loadDatabaseState,
  saveDatabaseState,
} from '../services/storageService';
import type { Banner, CustomerRecord, Order } from '../types/metjar';

// Regression guards for batch 1 (staff + banners + customer stats):
// - an org manager must actually subscribe to their org's users and
//   invitations, or staff/pending invites vanish after a refresh;
// - staff edits and banners must write Firestore before any success is
//   reported, with the exact key sets firestore.rules allows;
// - banners must never come back from the localStorage cache;
// - customer orders/spend are computed from live orders, not the
//   intentionally-zero stored counters.

const read = (rel: string) => readFileSync(path.resolve(process.cwd(), rel), 'utf8');
const keys = (obj: Record<string, unknown>) => Object.keys(obj).sort();

const banner: Banner = {
  id: 'bnr_1',
  orgId: 'org_1',
  title: 'عرض اليوم',
  description: 'خصم خاص',
  imageDataUrl: null,
  targetType: 'offer',
  targetId: 'ofr_1',
  startDate: '2026-12-21',
  endDate: '2026-12-31',
  isActive: true,
  createdAt: '2026-12-21T10:00:00.000Z',
};

test('banner serializer matches rules isValidBanner hasOnly key set', () => {
  assert.deepEqual(keys(bannerToFirestore(banner)), [
    'createdAt', 'description', 'endDate', 'id', 'imageDataUrl', 'isActive',
    'orgId', 'startDate', 'targetId', 'targetType', 'title',
  ]);
  const rules = read('firestore.rules');
  assert.match(rules, /match \/banners\/\{bannerId\}/);
  assert.match(rules, /isValidBanner\(incoming\(\), orgId, bannerId\)/);
  // A 'none' banner never carries a stale target id.
  assert.equal(
    bannerToFirestore({ ...banner, targetType: 'none', targetId: 'ofr_1' }).targetId,
    ''
  );
});

test('banner serializer rejects what the rules would reject, in Arabic', () => {
  assert.throws(() => bannerToFirestore({ ...banner, title: '  ' }), /عنوان البنر/);
  assert.throws(
    () => bannerToFirestore({ ...banner, title: 'x'.repeat(161) }),
    /عنوان البنر/
  );
  assert.throws(
    () => bannerToFirestore({ ...banner, description: 'x'.repeat(501) }),
    /وصف البنر/
  );
  assert.throws(
    () => bannerToFirestore({ ...banner, imageDataUrl: 'x'.repeat(500_001) }),
    /صورة البنر كبيرة/
  );
  assert.throws(() => bannerToFirestore({ ...banner, targetId: '' }), /اختر وجهة البنر/);
  assert.throws(
    () => bannerToFirestore({ ...banner, startDate: '2027-01-01', endDate: '2026-01-01' }),
    /تاريخ بداية البنر/
  );
});

test('banner converter normalizes legacy/unknown values', () => {
  const loaded = bannerFromFirestore('bnr_9', 'org_1', {
    title: 'بنر',
    targetType: 'external_url',
    isActive: true,
    createdAt: '2026-12-21T10:00:00.000Z',
  });
  assert.equal(loaded.orgId, 'org_1');
  assert.equal(loaded.targetType, 'none');
  assert.equal(loaded.imageDataUrl, null);
  assert.equal(loaded.targetId, '');
});

test('staff update payload is exactly the manager-allowed key set', () => {
  const payload = staffAccountUpdateToFirestore(
    {
      branchIds: ['br_1', 'br_1', 'br_2'],
      permissions: ['orders.view', 'orders.view'],
      isActive: false,
    },
    'SERVER_TIME'
  );
  assert.deepEqual(keys(payload), ['branchIds', 'isActive', 'permissions', 'updatedAt']);
  assert.deepEqual(payload.branchIds, ['br_1', 'br_2']);
  assert.deepEqual(payload.permissions, ['orders.view']);
  assert.equal(payload.isActive, false);
  assert.equal(payload.updatedAt, 'SERVER_TIME');
  // Partial updates stay partial (affectedKeys subset in the rules).
  assert.deepEqual(keys(staffAccountUpdateToFirestore({ isActive: true }, 'T')), [
    'isActive', 'updatedAt',
  ]);
  const rules = read('firestore.rules');
  assert.match(
    rules,
    /hasOnly\(\['name', 'branchIds', 'permissions', 'isActive', 'updatedAt'\]\)/
  );
});

test('staff update payload validates permissions and branch count', () => {
  assert.throws(
    () =>
      staffAccountUpdateToFirestore(
        { permissions: ['admin.all' as never] },
        'T'
      ),
    /صلاحيات الموظف/
  );
  assert.throws(
    () =>
      staffAccountUpdateToFirestore(
        { branchIds: Array.from({ length: 51 }, (_, i) => `br_${i}`) },
        'T'
      ),
    /50 فرعاً/
  );
  assert.throws(() => staffAccountUpdateToFirestore({}, 'T'), /لا توجد تغييرات/);
});

const customer = (partial: Partial<CustomerRecord>): CustomerRecord => ({
  id: 'uid_1',
  orgId: 'org_1',
  uid: 'uid_1',
  name: 'عميل',
  phone: '0500000000',
  lastAddress: '',
  ordersCount: 0,
  totalSpent: 0,
  lastOrderAt: '2026-12-21T10:00:00.000Z',
  ...partial,
});

const order = (partial: Partial<Order>): Order =>
  ({
    id: 'ord_1',
    orgId: 'org_1',
    customerId: 'uid_1',
    customerUid: 'uid_1',
    customerPhone: '0500000000',
    grandTotal: 50,
    status: 'completed',
    ...partial,
  }) as Order;

test('customer stats are computed from live orders, ignoring stored zeros', () => {
  const [stats] = computeCustomerStats(
    [customer({})],
    [
      order({ id: 'o1', grandTotal: 50.1 }),
      order({ id: 'o2', grandTotal: 25.2, status: 'new' }),
      // Cancelled: neither an order counted nor money spent.
      order({ id: 'o3', grandTotal: 999, status: 'cancelled' }),
      // Another organization's order and another customer's order.
      order({ id: 'o4', orgId: 'org_2', grandTotal: 70 }),
      order({ id: 'o5', customerId: 'uid_2', customerUid: 'uid_2', grandTotal: 70 }),
    ]
  );
  assert.equal(stats.ordersCount, 2);
  assert.equal(stats.totalSpent, 75.3);
});

test('customer stats match by customerId and legacy phone fallback', () => {
  const [byId, byPhone] = computeCustomerStats(
    [
      customer({ id: 'cust_legacy', uid: undefined, phone: '0511111111' }),
      customer({ id: 'uid_9', uid: 'uid_9', phone: '+966 52 222 2222' }),
    ],
    [
      order({ id: 'o1', customerId: 'cust_legacy', customerUid: '', grandTotal: 10 }),
      // No uid on the order at all: exact phone digits decide.
      order({
        id: 'o2', customerId: '', customerUid: '',
        customerPhone: '966522222222', grandTotal: 20,
      }),
      // A uid-bearing order for someone else must not phone-match.
      order({
        id: 'o3', customerId: 'uid_x', customerUid: 'uid_x',
        customerPhone: '966522222222', grandTotal: 30,
      }),
    ]
  );
  assert.equal(byId.ordersCount, 1);
  assert.equal(byId.totalSpent, 10);
  assert.equal(byPhone.ordersCount, 1);
  assert.equal(byPhone.totalSpent, 20);
});

test('banners are never loaded from or saved to the localStorage cache', () => {
  const backing = new Map<string, string>();
  (globalThis as { window?: unknown }).window = {
    localStorage: {
      getItem: (k: string) => backing.get(k) ?? null,
      setItem: (k: string, v: string) => void backing.set(k, v),
      removeItem: (k: string) => void backing.delete(k),
    },
  };
  backing.set(
    'metjar_catalog_cache_v2',
    JSON.stringify({ ...createEmptyDatabaseState(), banners: [banner] })
  );
  assert.deepEqual(loadDatabaseState().banners, []);
  saveDatabaseState({ ...createEmptyDatabaseState(), banners: [banner] });
  const parsed = JSON.parse(backing.get('metjar_catalog_cache_v2') ?? '{}') as {
    banners: unknown[];
  };
  assert.deepEqual(parsed.banners, []);
  assert.deepEqual(loadDatabaseState().banners, []);
});

test('org manager subscribes to own users/invitations and banners', () => {
  const ctx = read('src/contexts/PlatformContext.tsx');
  assert.match(ctx, /session\?\.role !== 'organization_manager' \|\| !session\.orgId/);
  assert.match(ctx, /subscribeOrgAccounts\(/);
  assert.match(ctx, /subscribeOrgInvitations\(/);
  assert.match(ctx, /subscribeBanners\(orgId,/);
  // Staff/banner writes hit Firestore before local success.
  const staffIdx = ctx.indexOf('await updateStaffAccountDoc(accountId, firestoreUpdates)');
  assert.ok(staffIdx > -1, 'updateStaffAccount must write Firestore');
  assert.match(ctx, /تعذر حفظ تغييرات الموظف/);
  assert.match(ctx, /await saveBannerDoc\(saved\)/);
  assert.match(ctx, /await deleteBannerDoc\(orgId, bannerId\)/);
  assert.match(ctx, /تعذر حفظ البنر في Firestore/);

  const service = read('src/services/firestoreDataService.ts');
  // Queries constrained exactly as the list rules require for a manager.
  assert.match(service, /query\(collection\(db, 'users'\), where\('organizationId', '==', orgId\)\)/);
  assert.match(
    service,
    /query\(collection\(db, 'invitations'\), where\('organizationId', '==', orgId\)\)/
  );
  assert.match(service, /'organizations', organizationId, 'banners'/);
  assert.match(service, /banners: Banner\[\]/);
});

test('invitation copy is honest: created, no email sent', () => {
  const ops = read('src/pages/org/sections/OperationsAndSettingsSections.tsx');
  assert.ok(!ops.includes('تم إرسال دعوة الموظف'), 'must not claim an email was sent');
  assert.match(ops, /تم إنشاء دعوة الموظف/);
  assert.match(ops, /لا يُرسل بريد تلقائياً؛ أخبر الموظف أن يدخل من مكان الدخول الواحد في موقعي الإلكتروني بنفس هذا البريد/);
  assert.match(ops, /computeCustomerStats\(/);
});

test('storefront banner targets work outside the current filter', () => {
  const storefront = read('src/pages/storefront/CustomerStorefront.tsx');
  // Product target searches the pre-filter branch catalog.
  assert.match(
    storefront,
    /allBranchProducts\.find\(\(item\) => item\.product\.id === banner\.targetId\)/
  );
  assert.ok(
    !storefront.includes('visibleBranchProducts.find'),
    'banner product must not be limited to the filtered list'
  );
  // Offer target is handled: highlight + scroll, branch switch if needed.
  assert.match(storefront, /banner\.targetType === 'offer'/);
  assert.match(storefront, /setHighlightedOfferId\(offer\.id\)/);
  assert.match(storefront, /store-offer-\$\{offer\.id\}/);
  // Banners come from the live subscription or the slug-resolved fetch.
  assert.match(storefront, /resolved\?\.banners/);
});
