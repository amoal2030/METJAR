import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  MAX_IMAGE_DATA_URL_CHARS,
  assertImageDataUrlFits,
  compressionSteps,
  scaledDimensions,
} from '../utils/imageCompression';
import {
  computeReportStats,
  filterReportOrders,
  localDateKey,
} from '../utils/reportLogic';
import { detectChimeOrders } from '../utils/soundAlert';
import { cleanSlugInput, slugify } from '../utils/i18n';
import {
  auditLogFromFirestore,
  auditLogToFirestore,
  branchDeletePlan,
  domainFromFirestore,
  domainToFirestore,
  offerHistoryFromFirestore,
  offerHistoryToFirestore,
  platformSettingsFromFirestore,
  platformSettingsToFirestore,
  productDeletePlan,
  productToFirestore,
  storeToFirestore,
} from '../services/firestoreDataService';
import { loadDatabaseState, saveDatabaseState, createEmptyDatabaseState } from '../services/storageService';
import type { Offer, Order, Product, StoreProfile } from '../types/metjar';

const read = (rel: string) =>
  readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

const order = (partial: Partial<Order>): Order =>
  ({
    id: 'ord_1',
    orgId: 'org_1',
    branchId: 'br_1',
    status: 'completed',
    grandTotal: 100,
    createdAt: '2026-12-21T10:00:00.000Z',
    ...partial,
  }) as Order;

test('image compression ladder fits the 500k-char rules cap', () => {
  assert.equal(MAX_IMAGE_DATA_URL_CHARS, 500_000);
  assert.deepEqual(scaledDimensions(4000, 3000, 1024), { width: 1024, height: 768 });
  assert.deepEqual(scaledDimensions(300, 200, 512), { width: 300, height: 200 });
  assert.deepEqual(scaledDimensions(0, 0, 512), { width: 1, height: 1 });
  const steps = compressionSteps(1600);
  for (let i = 1; i < steps.length; i += 1) {
    assert.ok(steps[i].maxDimension <= steps[i - 1].maxDimension);
    assert.ok(steps[i].quality < steps[i - 1].quality);
  }
  assert.throws(
    () => assertImageDataUrlFits('x'.repeat(500_001), 'logo'),
    /صورة الشعار كبيرة جداً/
  );
  assert.throws(
    () => assertImageDataUrlFits('x'.repeat(500_001), 'product'),
    /صورة المنتج كبيرة جداً/
  );
  assert.doesNotThrow(() => assertImageDataUrlFits('data:image/png;base64,' + 'x'.repeat(499_978), 'banner'));
  assert.doesNotThrow(() => assertImageDataUrlFits(null, 'banner'));
  // Every upload path compresses before saving.
  for (const [file, kind] of [
    ['pages/org/sections/StoreAndBranchesSections.tsx', "'logo'"],
    ['pages/org/sections/CatalogAndMarketingSections.tsx', "'product'"],
    ['pages/org/sections/CatalogAndMarketingSections.tsx', "'banner'"],
  ] as const) {
    assert.ok(read(file).includes(`compressImageFile(file, ${kind})`), `${file} ${kind}`);
  }
});

test('store/product serializers reject oversized images in Arabic', () => {
  const store = {
    id: 'str_1', orgId: 'org_1', name: 'متجر', slug: 'store-one', description: '',
    logoDataUrl: 'x'.repeat(500_001),
    palette: { primary: '#000', secondary: '#111', accent: '#C9A227', surface: '#fff', acceptedFromLogo: false },
    suggestedPalettes: [], activeSuggestionIndex: 0, moyasarStatus: 'not_configured',
    updatedAt: '2026-12-21T10:00:00.000Z',
  } as StoreProfile;
  assert.throws(() => storeToFirestore(store), /صورة الشعار كبيرة جداً/);
  const product = {
    id: 'prd_1', orgId: 'org_1', name: 'منتج', description: '',
    imageDataUrl: 'x'.repeat(500_001), basePrice: 10, categoryId: 'cat_1',
    isAvailable: true, isVisibleInStore: true, optionGroupIds: [], addonGroupIds: [],
    createdAt: '2026-12-21T10:00:00.000Z',
  } as Product;
  assert.throws(() => productToFirestore(product), /صورة المنتج كبيرة جداً/);
});

test('reports: average excludes cancelled, dates use the local day', () => {
  const stats = computeReportStats([
    order({ id: 'a', grandTotal: 100 }),
    order({ id: 'b', grandTotal: 50 }),
    order({ id: 'c', grandTotal: 999, status: 'cancelled' }),
  ]);
  assert.equal(stats.filteredCount, 3);
  assert.equal(stats.countedCount, 2);
  assert.equal(stats.totalRevenue, 150);
  assert.equal(stats.averageOrderValue, 75);
  assert.equal(computeReportStats([order({ status: 'cancelled' })]).averageOrderValue, 0);

  // 00:30 local time belongs to that local calendar day in every zone.
  const justAfterMidnight = new Date(2026, 0, 1, 0, 30);
  assert.equal(localDateKey(justAfterMidnight), '2026-01-01');
  const filtered = filterReportOrders(
    [
      order({ id: 'in', createdAt: justAfterMidnight.toISOString() }),
      order({ id: 'out', createdAt: new Date(2026, 0, 3, 12).toISOString() }),
      order({ id: 'other-org', orgId: 'org_2', createdAt: justAfterMidnight.toISOString() }),
    ],
    'org_1',
    { branchId: 'all', status: 'all', fromDate: '2026-01-01', toDate: '2026-01-01' }
  );
  assert.deepEqual(filtered.map((o) => o.id), ['in']);
  // The section uses the shared logic, not UTC slices / naive division.
  const ops = read('pages/org/sections/ReportsSection.tsx');
  assert.match(ops, /filterReportOrdersFull\(scopedOrders/);
  assert.match(ops, /report\.stats\.averageOrderValue/);
  assert.ok(!ops.includes('createdAt.slice(0, 10)'));
});

test('sound alert chimes only for genuinely new live orders', () => {
  const now = Date.parse('2026-12-21T12:00:00.000Z');
  const fresh = { id: 'o2', status: 'new' as const, createdAt: '2026-12-21T11:59:30.000Z' };
  // First snapshot seeds silently.
  assert.deepEqual(detectChimeOrders(null, [fresh], now), []);
  // A new arrival chimes; known orders and non-new statuses do not.
  assert.deepEqual(detectChimeOrders(new Set(['o1']), [fresh], now), ['o2']);
  assert.deepEqual(detectChimeOrders(new Set(['o2']), [fresh], now), []);
  assert.deepEqual(
    detectChimeOrders(new Set(), [{ ...fresh, status: 'confirming' as const }], now),
    []
  );
  // Old orders reappearing (cache-then-server) never chime.
  assert.deepEqual(
    detectChimeOrders(new Set(), [{ ...fresh, createdAt: '2026-12-20T12:00:00.000Z' }], now),
    []
  );
  // Wired into the live orders subscription with a persisted preference.
  const ctx = read('contexts/PlatformContext.tsx');
  assert.match(ctx, /detectChimeOrders\(previous, items\)/);
  assert.match(ctx, /playNewOrderChime\(\)/);
  assert.match(ctx, /loadSoundAlertPreference/);
  assert.match(ctx, /saveSoundAlertPreference\(enabled\)/);
});

test('custom domain is an honest request, never a reservation', () => {
  const ops = read('pages/org/sections/OperationsAndSettingsSections.tsx');
  assert.ok(!ops.includes('حجزه'), 'no reservation claim');
  assert.ok(!ops.includes('فحص التحقق'), 'no functionless verify button');
  assert.match(ops, /لا يحجز النطاق ولا يخدم متجرك بعد/);
  assert.match(ops, /تسجيل طلب النطاق/);
  const ctx = read('contexts/PlatformContext.tsx');
  assert.ok(!ctx.includes('verifyCustomDomain'));
  assert.match(ctx, /await saveDomainDoc\(record\)/);
  // Serializer emits exactly the rules key set, forced pending.
  const data = domainToFirestore(
    {
      id: 'dom_1', orgId: 'org_1', domain: 'shop.example.com',
      verificationToken: 'metjar-verify=tok_123', dnsStatus: 'verified',
      sslStatus: 'issued', createdAt: '2026-12-21T10:00:00.000Z',
    },
    'SERVER_TIME'
  );
  assert.deepEqual(Object.keys(data).sort(), [
    'createdAt', 'dnsStatus', 'domain', 'id', 'orgId', 'sslStatus', 'verificationToken',
  ]);
  assert.equal(data.dnsStatus, 'pending_verification');
  assert.equal(data.sslStatus, 'pending');
  assert.equal(data.createdAt, 'SERVER_TIME');
  const loaded = domainFromFirestore('dom_1', 'org_1', {
    domain: 'shop.example.com', verificationToken: 'metjar-verify=tok_123',
    dnsStatus: 'pending_verification', sslStatus: 'pending',
    createdAt: '2026-12-21T10:00:00.000Z',
  });
  assert.equal(loaded.domain, 'shop.example.com');
});

test('platform settings persist to Firestore and gate the landing directory', () => {
  const data = platformSettingsToFirestore(
    {
      platformName: 'موقعي الإلكتروني | METJAR', supportEmail: 'support@metjar.local',
      allowPublicStoreDirectory: false, defaultCurrency: 'SAR', maintenanceMode: false, announcementSlideSeconds: 7,
    },
    'SERVER_TIME'
  );
  assert.deepEqual(Object.keys(data).sort(), [
    'allowPublicStoreDirectory', 'announcementSlideSeconds', 'defaultCurrency',
    'maintenanceMode', 'platformName', 'supportEmail', 'updatedAt',
  ]);
  assert.equal(data.announcementSlideSeconds, 7);
  assert.equal(platformSettingsFromFirestore({}).announcementSlideSeconds, 5);
  assert.equal(data.updatedAt, 'SERVER_TIME');
  assert.equal(
    platformSettingsFromFirestore({ allowPublicStoreDirectory: false }).allowPublicStoreDirectory,
    false
  );
  assert.throws(
    () => platformSettingsToFirestore({ ...platformSettingsFromFirestore({}), platformName: ' ' }),
    /اسم المنصة/
  );
  const ctx = read('contexts/PlatformContext.tsx');
  assert.match(ctx, /await savePlatformSettingsDoc\(next\)/);
  assert.match(ctx, /subscribePlatformSettings\(/);
  const landing = read('pages/LandingAndAuthPage.tsx');
  assert.match(landing, /showStoreDirectory = db\.platformSettings\.allowPublicStoreDirectory/);
  assert.match(landing, /\{showStoreDirectory && \(/);
  const admin = read('pages/platform/PlatformAdminDashboard.tsx');
  assert.match(admin, /await updatePlatformSettings\(settingsDraft\)/);
  assert.match(admin, /لا يظهران للزوار بعد/);
});

test('branch/product deletes clean overrides and offer productIds in-batch', () => {
  assert.deepEqual(branchDeletePlan('org_1', 'br_1', ['ov_1', 'ov_2']).deletes, [
    ['organizations', 'org_1', 'branchOverrides', 'ov_1'],
    ['organizations', 'org_1', 'branchOverrides', 'ov_2'],
    ['organizations', 'org_1', 'branches', 'br_1'],
  ]);
  const offer = {
    id: 'ofr_1', orgId: 'org_1', title: 'عرض', description: '',
    discountType: 'percentage', discountValue: 10, discountScope: 'base_only',
    scopeType: 'products_group', productIds: ['prd_2'], branchIds: [],
    startDate: '', endDate: '', isActive: true, createdAt: '2026-12-21T10:00:00.000Z',
  } as Offer;
  const plan = productDeletePlan('org_1', 'prd_1', ['ov_9'], [offer]);
  assert.deepEqual(plan.deletes, [
    ['organizations', 'org_1', 'branchOverrides', 'ov_9'],
    ['organizations', 'org_1', 'products', 'prd_1'],
  ]);
  assert.equal(plan.writes.length, 1);
  assert.deepEqual(plan.writes[0].path, ['organizations', 'org_1', 'offers', 'ofr_1']);
  assert.deepEqual(plan.writes[0].data.productIds, ['prd_2']);
  const ctx = read('contexts/PlatformContext.tsx');
  assert.match(ctx, /deleteBranchDoc\(orgId, branchId, overrideIds\)/);
  assert.match(ctx, /deleteProductDoc\(orgId, productId, overrideIds, updatedOffers\)/);
});

test('major deletes require confirmation first', () => {
  for (const file of [
    'pages/org/sections/CatalogAndMarketingSections.tsx',
    'pages/org/sections/StoreAndBranchesSections.tsx',
    'pages/org/sections/OperationsAndSettingsSections.tsx',
  ]) {
    const src = read(file);
    assert.match(src, /ConfirmDeleteModal/, file);
    assert.match(src, /setPendingDelete\(\{/, file);
  }
  const modal = read('components/common/ConfirmDeleteModal.tsx');
  assert.match(modal, /اضغط مطولاً للحذف نهائياً/);
});

test('copied store link is the saved slug; slug cleanup is warned', () => {
  assert.equal(cleanSlugInput('  My Store!  '), 'my-store');
  assert.equal(cleanSlugInput('متجر النور'), '');
  assert.equal(slugify('My Store'), 'my-store');
  const store = read('pages/org/sections/StoreAndBranchesSections.tsx');
  assert.match(store, /navigator\.clipboard\.writeText\(savedUrl\)/);
  assert.ok(!store.includes('writeText(liveUrl)'));
  assert.match(store, /سيُنظَّف الرابط قبل الحفظ/);
  assert.match(store, /رابط متجرك المحفوظ حالياً/);
});

test('store save error only blames the slug when it changed', () => {
  const ctx = read('contexts/PlatformContext.tsx');
  assert.match(ctx, /slugChanged\n\s*\? `تعذر حفظ بيانات المتجر في Firestore \(قد يكون معرّف الرابط/);
  assert.match(ctx, /: `تعذر حفظ بيانات المتجر في Firestore: \$\{reason\}`/);
});

test('employee permissions: products.view is read-only, reports need orders', () => {
  const catalog = read('pages/org/sections/CatalogAndMarketingSections.tsx');
  assert.match(catalog, /canManage =\n\s+session\?\.role === 'organization_manager' \|\| hasPermission\('products\.manage'\)/);
  assert.match(catalog, /\{canManage && !isHospital && <MenuPdfImport/);
  assert.match(catalog, /\{canManage && \(\n\s+<div className="flex items-center gap-2">/);
  const dashboard = read('pages/org/OrgDashboard.tsx');
  assert.match(
    dashboard,
    /hasPermission\('reports\.view'\) && hasPermission\('orders\.view'\)/
  );
});

test('offer history and audit logs are Firestore-backed with exact key sets', () => {
  const history = offerHistoryToFirestore({
    id: 'oh_1', orgId: 'org_1', offerId: 'ofr_1', offerTitle: 'عرض',
    action: 'created', actorName: 'مدير', timestamp: '2026-12-21T10:00:00.000Z',
    details: 'x'.repeat(500),
  });
  assert.deepEqual(Object.keys(history).sort(), [
    'action', 'actorName', 'details', 'id', 'offerId', 'offerTitle', 'orgId', 'timestamp',
  ]);
  assert.equal((history.details as string).length, 400);
  assert.equal(
    offerHistoryFromFirestore('oh_1', 'org_1', { action: 'bogus' }).action,
    'updated'
  );
  const audit = auditLogToFirestore(
    {
      id: 'aud_1', orgId: 'org_1', actorId: 'uid_1', actorName: 'مدير',
      actorRole: 'organization_manager', action: 'org.product_deleted',
      target: 'prd_1', timestamp: '2026-12-21T10:00:00.000Z',
    },
    'SERVER_TIME'
  );
  assert.deepEqual(Object.keys(audit).sort(), [
    'action', 'actorId', 'actorName', 'actorRole', 'createdAt', 'id', 'orgId', 'target',
  ]);
  assert.equal(audit.createdAt, 'SERVER_TIME');
  assert.throws(
    () =>
      auditLogToFirestore({
        id: 'aud_2', orgId: null, actorId: 'uid_1', actorName: 'مدير',
        actorRole: 'platform_admin', action: 'platform.settings_updated',
        target: 'PlatformSettings', timestamp: '2026-12-21T10:00:00.000Z',
      }),
    /يتطلب مؤسسة/
  );
  assert.equal(
    auditLogFromFirestore('aud_1', 'org_1', { actorRole: 'employee', createdAt: '2026-12-21T10:00:00.000Z' }).actorRole,
    'employee'
  );
  const ctx = read('contexts/PlatformContext.tsx');
  assert.match(ctx, /saveOfferDoc\(saved, historyEntry\)/);
  assert.match(ctx, /deleteOfferDoc\(orgId, offerId, historyEntry\)/);
  assert.match(ctx, /void saveAuditLogDoc\(entry\)/);
  assert.match(ctx, /subscribeOfferHistory\(orgId/);
  assert.match(ctx, /subscribeAuditLogs\(orgId/);
  assert.match(ctx, /subscribeDomains\(orgId/);
  // Platform-level audit entries are labelled device-only in the UI.
  assert.match(read('pages/platform/PlatformAdminDashboard.tsx'), /تظهر على هذا الجهاز فقط/);
});

test('history/audit/domain slices never resurrect from local cache', () => {
  const state = createEmptyDatabaseState();
  state.offerHistory = [
    { id: 'oh_1', orgId: 'org_1', offerId: 'ofr_1', offerTitle: 'عرض', action: 'created', actorName: 'مدير', timestamp: '2026-12-21T10:00:00.000Z', details: '' },
  ];
  state.auditLogs = [
    { id: 'aud_1', orgId: 'org_1', actorId: 'uid_1', actorName: 'مدير', actorRole: 'organization_manager', action: 'x', target: 'y', timestamp: '2026-12-21T10:00:00.000Z' },
  ];
  state.domains = [
    { id: 'dom_1', orgId: 'org_1', domain: 'shop.example.com', verificationToken: 'metjar-verify=tok', dnsStatus: 'pending_verification', sslStatus: 'pending', createdAt: '2026-12-21T10:00:00.000Z' },
  ];
  saveDatabaseState(state);
  const loaded = loadDatabaseState();
  assert.deepEqual(loaded.offerHistory, []);
  assert.deepEqual(loaded.auditLogs, []);
  assert.deepEqual(loaded.domains, []);
});

test('quota failure in session check is named, not a generic permissions error', async () => {
  const { mapAuthErrorToArabic } = await import('../services/firebaseErrors');
  const wrapped = new Error(
    JSON.stringify({ error: 'Quota exceeded.', operationType: 'get', path: 'users/x' })
  );
  assert.match(mapAuthErrorToArabic(wrapped, 'تعذر التحقق من الصلاحيات.'), /حد الاستخدام اليومي/);
  assert.match(
    mapAuthErrorToArabic({ code: 'resource-exhausted' }, 'fallback'),
    /حسابك وبياناتك سليمة/
  );
});

test('landing guest does not subscribe to full catalogs; count only when live', () => {
  const ctx = read('contexts/PlatformContext.tsx');
  assert.match(ctx, /needsCatalog/);
  // Even a storefront guest no longer subscribes to catalogs: the slug
  // resolver fetches that one store's catalog once (quota, 2026-12-24).
  assert.ok(!ctx.includes('Boolean(storefrontSlug) ||'));
  const landing = read('pages/LandingAndAuthPage.tsx');
  assert.match(landing, /liveCatalogLoaded\.has\(`\$\{store\.orgId\}:products`\)/);
});

test('every sign-in path names quota and unknown codes, never bare generic', async () => {
  const { mapAuthErrorToArabic } = await import('../services/firebaseErrors');
  // Google + email fallbacks with a wrapped quota failure (JSON, no code).
  const wrapped = new Error(JSON.stringify({ error: 'Quota exceeded.', path: 'users/x' }));
  assert.match(mapAuthErrorToArabic(wrapped, 'تعذر تسجيل الدخول عبر Google. حاول مرة أخرى.'), /حد الاستخدام اليومي/);
  assert.match(mapAuthErrorToArabic(wrapped, 'تعذر تسجيل الدخول بالبريد.'), /حد الاستخدام اليومي/);
  // Prefixed Firestore code and REST-style 429 message.
  assert.match(mapAuthErrorToArabic({ code: 'firestore/resource-exhausted' }, 'x'), /حد الاستخدام اليومي/);
  assert.match(mapAuthErrorToArabic(new Error('HTTP 429'), 'x'), /حد الاستخدام اليومي/);
  // Wrong credentials stay specific; unknown codes are named, not swallowed.
  assert.match(mapAuthErrorToArabic({ code: 'auth/invalid-credential' }, 'x'), /بيانات الدخول غير صحيحة/);
  assert.match(
    mapAuthErrorToArabic({ code: 'auth/web-storage-unsupported' }, 'تعذر تسجيل الدخول عبر Google.'),
    /رمز الخطأ: auth\/web-storage-unsupported/
  );
});

test('stale bundle reloads once for a newer build only', async () => {
  const { shouldReloadForBuild } = await import('../services/buildVersion');
  assert.equal(shouldReloadForBuild('2026-12-23T18:00:00Z', '2026-12-23T19:00:00Z'), true);
  assert.equal(shouldReloadForBuild('2026-12-23T19:00:00Z', '2026-12-23T19:00:00Z'), false);
  assert.equal(shouldReloadForBuild('dev', '2026-12-23T19:00:00Z'), false);
  assert.equal(shouldReloadForBuild('x', undefined), false);
  const main = read('main.tsx');
  assert.match(main, /checkForNewerBuild/);
});
