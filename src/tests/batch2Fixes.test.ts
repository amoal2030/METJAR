import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  isEmailAlreadyInUseError,
  mapAuthErrorToArabic,
  toArabicFirebaseError,
} from '../services/firebaseErrors';
import {
  computeSelectedExtras,
  filterProductsByVisibleCategories,
  isLiveCatalogLoaded,
  liveCatalogKey,
  pickCatalogSlice,
  resolveFulfillmentType,
  shouldResetCustomerState,
  toggleSingleChoiceOption,
} from '../services/storefrontLogic';
import { APPLICATION_BUSINESS_TYPE_LABELS } from '../services/firestoreDataService';

const read = (rel: string) =>
  readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('auth errors map to Arabic for every email/password path code', () => {
  const cases: Array<[string, RegExp]> = [
    ['auth/invalid-credential', /بيانات الدخول غير صحيحة/],
    ['auth/weak-password', /كلمة المرور ضعيفة/],
    ['auth/invalid-email', /البريد الإلكتروني غير صحيح/],
    ['auth/too-many-requests', /محاولات كثيرة/],
    ['auth/network-request-failed', /تعذر الاتصال بالشبكة/],
    ['auth/user-disabled', /تم تعطيل هذا الحساب/],
    ['auth/user-not-found', /لا يوجد حساب/],
    ['auth/wrong-password', /كلمة المرور غير صحيحة/],
    ['auth/email-already-in-use', /لديه حساب بالفعل/],
    ['auth/credential-already-in-use', /مرتبطة بحساب آخر/],
    ['auth/provider-already-linked', /مربوط بحسابك بالفعل/],
    ['auth/requires-recent-login', /سجّل الخروج ثم الدخول مجدداً/],
    ['permission-denied', /رفضت قواعد Firestore/],
    ['unavailable', /غير متاحة مؤقتاً/],
  ];
  for (const [code, pattern] of cases) {
    assert.match(mapAuthErrorToArabic({ code }, 'fallback'), pattern, code);
  }
  // Codes embedded in FirebaseError messages / Firestore JSON are found.
  assert.match(
    mapAuthErrorToArabic(new Error('Firebase: Error (auth/weak-password).'), 'fallback'),
    /كلمة المرور ضعيفة/
  );
  assert.match(
    mapAuthErrorToArabic(
      new Error(JSON.stringify({ error: '[code=permission-denied]: Missing or insufficient permissions.' })),
      'fallback'
    ),
    /رفضت قواعد Firestore/
  );
  // Unknown JSON never leaks: Arabic fallback wins.
  assert.equal(
    mapAuthErrorToArabic(new Error('{"error":"boom"}'), 'تعذر قبول الدعوة.'),
    'تعذر قبول الدعوة.'
  );
});

test('email-already-in-use stays detectable despite the Arabic message', () => {
  const wrapped = toArabicFirebaseError(
    { code: 'auth/email-already-in-use', message: 'Firebase: Error (auth/email-already-in-use).' },
    'fallback'
  );
  assert.match(wrapped.message, /لديه حساب بالفعل/);
  assert.ok(!wrapped.message.includes('auth/email-already-in-use'));
  assert.equal(wrapped.code, 'auth/email-already-in-use');
  assert.equal(isEmailAlreadyInUseError(wrapped), true);
  assert.equal(isEmailAlreadyInUseError(new Error('auth/email-already-in-use')), true);
  assert.equal(isEmailAlreadyInUseError({ code: 'auth/weak-password' }), false);
  // The invited-registration UI branches on the code, not the message.
  const landing = read('pages/LandingAndAuthPage.tsx');
  assert.match(landing, /isEmailAlreadyInUseError\(err\)/);
});

test('every auth path wraps failures in Arabic (no raw/JSON errors)', () => {
  const auth = read('services/authService.ts');
  for (const fn of [
    'signInWithEmailForPortal',
    'registerInvitedUserWithEmail',
    'completePendingCredentialLink',
    'linkGoogleToSignedInAccount',
    'linkEmailPasswordToSignedInAccount',
    'acceptRoleInvitation',
    'requestPasswordReset',
  ]) {
    const start = auth.indexOf(`export async function ${fn}`);
    assert.ok(start >= 0, fn);
    const slice = auth.slice(start, start + 2600);
    assert.match(slice, /toArabicFirebaseError/, `${fn} must map errors to Arabic`);
  }
  // Password reset: real Firebase call + honest conditional wording.
  assert.match(auth, /sendPasswordResetEmail\(services\.auth, cleanEmail\)/);
  assert.match(auth, /إن كان هذا البريد مسجلاً في موقعي الإلكتروني/);
  // Forgot-password entry in both email portal forms (staff + admin).
  const landing = read('pages/LandingAndAuthPage.tsx');
  assert.equal((landing.match(/نسيت كلمة المرور؟/g) ?? []).length >= 2, true);
  assert.match(landing, /handleForgotPassword/);
  // Order-status change failures are Arabic too.
  const data = read('services/firestoreDataService.ts');
  const orderStatus = data.slice(data.indexOf('export async function updateOrderStatusInFirestore'));
  assert.match(orderStatus.slice(0, 1400), /mapFirebaseErrorToArabic\(error, 'تعذر تغيير حالة الطلب/);
});

test('live-loaded empty slices never resurrect the resolved snapshot', () => {
  const resolved = [{ id: 'old' }];
  // Not loaded yet: resolved snapshot is shown.
  assert.deepEqual(pickCatalogSlice(false, [], resolved), resolved);
  assert.deepEqual(pickCatalogSlice(false, [{ id: 'cache' }], undefined), [{ id: 'cache' }]);
  // Live delivered empty (everything deleted): empty wins.
  assert.deepEqual(pickCatalogSlice(true, [], resolved), []);
  assert.deepEqual(pickCatalogSlice(true, [{ id: 'live' }], resolved), [{ id: 'live' }]);

  const loaded = new Set([liveCatalogKey('org1', 'products')]);
  assert.equal(isLiveCatalogLoaded(loaded, 'org1', 'products'), true);
  assert.equal(isLiveCatalogLoaded(loaded, 'org1', 'offers'), false);
  assert.equal(isLiveCatalogLoaded(loaded, 'org2', 'products'), false);
  assert.equal(isLiveCatalogLoaded(loaded, undefined, 'products'), false);

  // The storefront decides by the loaded flag for every slice, never
  // by list length.
  const storefront = read('pages/storefront/CustomerStorefront.tsx');
  for (const slice of [
    'branches', 'categories', 'products', 'optionGroups',
    'addonGroups', 'branchOverrides', 'offers', 'banners',
  ]) {
    assert.ok(storefront.includes(`'${slice}'`), slice);
  }
  assert.ok(!/db\w+\.length > 0 \?/.test(storefront), 'no length-based slice fallback');
  assert.ok(!storefront.includes('liveBannersOrgId'), 'banner special case generalized');
  // PlatformContext marks slices on live delivery.
  const ctx = read('contexts/PlatformContext.tsx');
  assert.match(ctx, /markLoaded\(orgId, 'products'\)/);
  assert.match(ctx, /liveCatalogLoaded/);
});

test('fulfillment syncs with branch support', () => {
  assert.equal(
    resolveFulfillmentType({ supportsPickup: false, supportsDelivery: true }, 'pickup'),
    'delivery'
  );
  assert.equal(
    resolveFulfillmentType({ supportsPickup: true, supportsDelivery: false }, 'delivery'),
    'pickup'
  );
  assert.equal(
    resolveFulfillmentType({ supportsPickup: true, supportsDelivery: true }, 'delivery'),
    'delivery'
  );
  assert.equal(
    resolveFulfillmentType({ supportsPickup: false, supportsDelivery: false }, 'pickup'),
    'pickup'
  );
  assert.equal(resolveFulfillmentType(null, 'delivery'), 'delivery');
  const storefront = read('pages/storefront/CustomerStorefront.tsx');
  assert.match(storefront, /resolveFulfillmentType\(activeBranch, current\)/);
  assert.match(storefront, /resolveFulfillmentType\(nextBranch, current\)/);
});

test('products of hidden/deleted categories do not show', () => {
  const products = [
    { id: 'a', categoryId: 'visible' },
    { id: 'b', categoryId: 'hidden' },
    { id: 'c', categoryId: 'deleted' },
    { id: 'd', categoryId: '' },
  ];
  assert.deepEqual(
    filterProductsByVisibleCategories(products, new Set(['visible'])).map((p) => p.id),
    ['a']
  );
  const storefront = read('pages/storefront/CustomerStorefront.tsx');
  assert.match(storefront, /filterProductsByVisibleCategories\(/);
  assert.match(storefront, /categoriesKnown/);
});

test('cart/personal state resets on sign-out or account switch only', () => {
  assert.equal(shouldResetCustomerState('userA', null), true);
  assert.equal(shouldResetCustomerState('userA', 'userB'), true);
  assert.equal(shouldResetCustomerState('userA', 'userA'), false);
  // Guest first sign-in keeps the cart for checkout.
  assert.equal(shouldResetCustomerState(null, 'userA'), false);
  assert.equal(shouldResetCustomerState(null, null), false);
  const storefront = read('pages/storefront/CustomerStorefront.tsx');
  assert.match(storefront, /shouldResetCustomerState\(previousUserId, nextUserId\)/);
  assert.match(storefront, /setLastPlacedOrder\(null\)/);
  assert.match(storefront, /lastPlacedOrder\?\.customerUid === session\.userId/);
});

test('optional single-choice option deselects; required keeps selection', () => {
  assert.deepEqual(toggleSingleChoiceOption([], 'x', 0), ['x']);
  assert.deepEqual(toggleSingleChoiceOption(['x'], 'x', 0), []);
  assert.deepEqual(toggleSingleChoiceOption(['x'], 'y', 0), ['y']);
  assert.deepEqual(toggleSingleChoiceOption(['x'], 'x', 1), ['x']);
  const storefront = read('pages/storefront/CustomerStorefront.tsx');
  assert.match(storefront, /toggleSingleChoiceOption\(chosen, ch\.id, minSelect\)/);
});

test('modal extras total feeds the displayed total with quantity', () => {
  const { extrasTotal, summaryParts } = computeSelectedExtras({
    optionGroups: [
      {
        id: 'size', orgId: 'o', name: 'الحجم', required: false, minSelect: 0, maxSelect: 1,
        choices: [
          { id: 's', label: 'صغير', priceDelta: 0 },
          { id: 'l', label: 'كبير', priceDelta: 5 },
        ],
      },
    ],
    selectedOptionChoices: { size: ['l'] },
    addonGroups: [
      {
        id: 'extras', orgId: 'o', name: 'إضافات', minSelect: 0, maxSelect: 0,
        items: [{ id: 'cheese', label: 'جبن', price: 3 }],
      },
    ],
    selectedAddonIds: { extras: ['cheese'] },
  });
  assert.equal(extrasTotal, 8);
  assert.deepEqual(summaryParts, ['الحجم: كبير', '+ جبن']);
  const storefront = read('pages/storefront/CustomerStorefront.tsx');
  assert.match(storefront, /modalPricing\.discountedPrice \* modalQty/);
  assert.match(storefront, /الإجمالي مع الخيارات/);
});

test('no open branch shows a clear message; add/submit use on-primary', () => {
  const storefront = read('pages/storefront/CustomerStorefront.tsx');
  assert.match(storefront, /activeProductModal && !activeBranch/);
  assert.match(storefront, /لا يوجد فرع مفتوح حالياً/);
  assert.match(storefront, /bg-store-primary text-store-on-primary text-sm font-semibold/);
  assert.match(storefront, /bg-store-primary text-store-on-primary text-sm font-bold/);
  assert.ok(
    !/onClick=\{handleAddToCart\}[\s\S]{0,200}text-white/.test(storefront),
    'add-to-cart must not hard-code white text'
  );
});

test('organization application: double-submit guard and stable id', () => {
  const landing = read('pages/LandingAndAuthPage.tsx');
  assert.match(landing, /applicationSubmittingRef\.current \|\| applicationSent/);
  assert.match(landing, /submitOrganizationApplication\(application, applicationIdRef\.current\)/);
  const data = read('services/firestoreDataService.ts');
  assert.match(data, /applicationId\?: string/);
  assert.match(data, /doc\(db, 'organizationApplications', applicationId\)/);
});

test('admin applications: loading state, business type, clickable contact', () => {
  assert.equal(APPLICATION_BUSINESS_TYPE_LABELS.restaurant.ar, 'مطعم');
  assert.equal(APPLICATION_BUSINESS_TYPE_LABELS.cafe.en, 'Cafe');
  const admin = read('pages/platform/PlatformAdminDashboard.tsx');
  assert.match(admin, /applicationsLoading/);
  assert.match(admin, /جارٍ تحميل طلبات فتح المؤسسات/);
  assert.match(admin, /APPLICATION_BUSINESS_TYPE_LABELS\[app\.businessType\]/);
  assert.match(admin, /href=\{safeMailtoHref\(app\.email\)\}/);
  assert.match(admin, /href=\{safeTelHref\(app\.phone/);
});
