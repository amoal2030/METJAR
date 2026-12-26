import { initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore, type DocumentReference, type Firestore } from 'firebase-admin/firestore';
import { defineSecret, defineString } from 'firebase-functions/params';
import { HttpsError, onCall, onRequest, type CallableRequest } from 'firebase-functions/v2/https';
import {
  asArray,
  asNumber,
  asString,
  cleanText,
  constantTimeEqual,
  decodeGatewayConfig,
  decryptValue,
  encryptValue,
  isValidId,
  orderDocumentId,
  orderNumberForDocumentId,
  refundAmountHalalas,
  repriceOrder,
  requestFingerprint,
  round2,
  subscriptionLocked,
  timestampToIso,
  validatePublishableKey,
  validateSecretKey,
  verifyMoyasarPayment as verifyMoyasarPaymentData,
  type EncryptedValue,
  type PaymentMode,
  type Raw,
} from './core';
import { MoyasarClient, MoyasarError } from './moyasar';

/**
 * METJAR payment server (prepared 2026-12-26, not deployed).
 *
 * Deployment is deliberately gated on محمد enabling Blaze himself and
 * then explicitly approving publication of these functions and the
 * prepared Firestore rules. Until then the web build keeps
 * VITE_PAYMENT_SERVER_ENABLED=false and electronic checkout remains a
 * clearly labelled test simulation with no charge.
 */
const REGION = 'europe-west2';
const encryptionKey = defineSecret('METJAR_PAYMENT_ENCRYPTION_KEY');
const publicBaseUrl = defineString('METJAR_PUBLIC_URL', {
  default: 'https://amoal2030.github.io/METJAR',
});
const databaseId = defineString('METJAR_FIRESTORE_DATABASE_ID', {
  default: 'ai-studio-fe68ec70-bf9c-4d30-8e50-a6a4ba5c0463',
});

const app = initializeApp();
let cachedDb: Firestore | null = null;
function db(): Firestore {
  if (!cachedDb) cachedDb = getFirestore(app, databaseId.value());
  return cachedDb;
}

const callableOptions = {
  region: REGION,
  secrets: [encryptionKey],
  timeoutSeconds: 60,
  memory: '512MiB' as const,
  maxInstances: 10,
  concurrency: 20,
  cors: true,
};

function fail(code: 'unauthenticated' | 'permission-denied' | 'invalid-argument' | 'not-found' | 'failed-precondition' | 'already-exists' | 'internal' | 'unavailable', message: string): never {
  throw new HttpsError(code, message);
}

function authOf(request: CallableRequest): { uid: string; token: Raw } {
  if (!request.auth?.uid) fail('unauthenticated', 'سجّل الدخول أولاً.');
  return { uid: request.auth.uid, token: (request.auth.token ?? {}) as Raw };
}

function providerOf(token: Raw): string {
  return asString(token.firebase?.sign_in_provider);
}

function verified(token: Raw): boolean {
  return token.email_verified === true || providerOf(token) === 'google.com';
}

async function userDoc(uid: string): Promise<Raw | null> {
  const snap = await db().collection('users').doc(uid).get();
  return snap.exists ? (snap.data() as Raw) : null;
}

async function isPlatformAdmin(uid: string, token: Raw): Promise<boolean> {
  if (!verified(token) || !['google.com', 'password'].includes(providerOf(token))) return false;
  const snap = await db().collection('platform_admins').doc(uid).get();
  return snap.exists && snap.data()?.isActive === true;
}

async function requireOrgManager(request: CallableRequest, orgId: string): Promise<{ uid: string; user: Raw }> {
  const { uid, token } = authOf(request);
  if (!isValidId(orgId)) fail('invalid-argument', 'معرف المؤسسة غير صالح.');
  if (!verified(token) || !['google.com', 'password'].includes(providerOf(token))) {
    fail('permission-denied', 'يلزم دخول موثّق لمدير المؤسسة.');
  }
  if (await isPlatformAdmin(uid, token)) {
    fail('permission-denied', 'حساب مدير المنصة لا يدير بوابة دفع مؤسسة؛ يدخل مدير المؤسسة بحسابه.');
  }
  const user = await userDoc(uid);
  if (!user || user.isActive !== true || user.role !== 'organization_manager' || user.organizationId !== orgId) {
    fail('permission-denied', 'هذه العملية لمدير المؤسسة فقط.');
  }
  return { uid, user };
}

async function requireCheckoutCustomer(request: CallableRequest, orgId: string): Promise<{ uid: string; user: Raw | null }> {
  const { uid, token } = authOf(request);
  const user = await userDoc(uid);
  if (user && user.isActive !== true) fail('permission-denied', 'هذا الحساب موقوف.');
  const orgStaff = user && ['employee', 'organization_manager'].includes(user.role) && user.organizationId === orgId;
  if (providerOf(token) === 'google.com') return { uid, user };
  if (token.email_verified === true && orgStaff) return { uid, user };
  fail('permission-denied', 'إتمام الطلب للعملاء يكون بتسجيل الدخول بحساب Google.');
}

function secretRef(orgId: string): DocumentReference {
  return db().collection('paymentSecrets').doc(orgId);
}

interface OrgSecret {
  mode: PaymentMode;
  secretKey: string;
  webhookToken: string;
  updatedAt: string;
}

async function loadOrgSecret(orgId: string): Promise<OrgSecret | null> {
  const snap = await secretRef(orgId).get();
  if (!snap.exists) return null;
  const data = snap.data() as Raw;
  const mode = data.mode === 'live' ? 'live' : data.mode === 'test' ? 'test' : null;
  if (!mode || !data.encrypted) return null;
  const plain = decryptValue(data.encrypted as EncryptedValue, encryptionKey.value(), `metjar-payment-secret:${orgId}`);
  const parsed = JSON.parse(plain) as Raw;
  return {
    mode,
    secretKey: validateSecretKey(parsed.secretKey, mode),
    webhookToken: asString(parsed.webhookToken),
    updatedAt: timestampToIso(data.updatedAt),
  };
}

async function loadCollection(orgId: string, name: string): Promise<Raw[]> {
  const snap = await db().collection('organizations').doc(orgId).collection(name).get();
  return snap.docs.map((doc) => ({ id: doc.id, ...(doc.data() as Raw) }));
}

async function loadOrgAndStore(orgId: string): Promise<{ org: Raw; store: Raw }> {
  const orgRef = db().collection('organizations').doc(orgId);
  const [orgSnap, storesSnap] = await Promise.all([
    orgRef.get(),
    orgRef.collection('stores').limit(5).get(),
  ]);
  if (!orgSnap.exists) fail('not-found', 'المؤسسة غير موجودة.');
  if (storesSnap.empty) fail('not-found', 'متجر المؤسسة غير موجود.');
  const storeDoc = storesSnap.docs[0];
  return {
    org: { id: orgSnap.id, ...(orgSnap.data() as Raw) },
    store: { id: storeDoc.id, ...(storeDoc.data() as Raw) },
  };
}

function publicStoreUrl(storeSlug: string, orgId: string, orderId: string): string {
  const base = publicBaseUrl.value().replace(/\/+$/, '');
  const params = new URLSearchParams({ payment_return: '1', orgId, orderId });
  return `${base}/store/${encodeURIComponent(storeSlug)}?${params.toString()}`;
}

function attemptRef(orgId: string, attemptId: string): DocumentReference {
  return db().collection('organizations').doc(orgId).collection('paymentAttempts').doc(attemptId);
}

function orderRef(orgId: string, orderId: string): DocumentReference {
  return db().collection('organizations').doc(orgId).collection('orders').doc(orderId);
}

async function applyVerifiedPayment(params: {
  orgId: string;
  orderId: string;
  payment: Raw;
  expectedAmountHalalas: number;
  currency: string;
  mode: PaymentMode;
  eventId?: string;
}): Promise<{ paymentStatus: string; duplicate: boolean }> {
  const verifiedPayment = verifyMoyasarPaymentData(params.payment, {
    orgId: params.orgId,
    orderId: params.orderId,
    amountHalalas: params.expectedAmountHalalas,
    currency: params.currency,
    mode: params.mode,
  });
  const paymentId = cleanText(params.payment.id, 'معرف عملية ميسر', 128);
  const refundedHalalas = verifiedPayment.refundedHalalas;
  let nextPaymentStatus = 'pending_gateway';
  if (refundedHalalas >= params.expectedAmountHalalas && refundedHalalas > 0) nextPaymentStatus = 'refunded';
  else if (refundedHalalas > 0) nextPaymentStatus = 'partially_refunded';
  else if (verifiedPayment.paid) nextPaymentStatus = 'paid_verified';
  else if (verifiedPayment.failed) nextPaymentStatus = 'failed';

  let duplicate = false;
  await db().runTransaction(async (tx) => {
    const orderSnap = await tx.get(orderRef(params.orgId, params.orderId));
    if (!orderSnap.exists) fail('not-found', 'الطلب غير موجود.');
    const order = orderSnap.data() as Raw;
    if (params.eventId) {
      const eventRef = db().collection('paymentEvents').doc(params.eventId);
      const eventSnap = await tx.get(eventRef);
      if (eventSnap.exists) {
        duplicate = true;
        return;
      }
      tx.create(eventRef, {
        orgId: params.orgId,
        orderId: params.orderId,
        paymentId,
        providerStatus: verifiedPayment.status,
        createdAt: FieldValue.serverTimestamp(),
      });
    }
    if (order.paymentStatus === nextPaymentStatus && order.paymentId === paymentId &&
        asNumber(order.refundedHalalas) === refundedHalalas) {
      duplicate = true;
      return;
    }
    const timeline = asArray<Raw>(order.timeline);
    const note = nextPaymentStatus === 'paid_verified'
      ? 'تم تأكيد الدفع الإلكتروني عبر ميسر خادمياً'
      : nextPaymentStatus === 'failed'
        ? 'فشل الدفع الإلكتروني عبر ميسر؛ لا تجهّز الطلب حتى يدفع العميل'
        : nextPaymentStatus === 'refunded'
          ? 'تم استرجاع مبلغ الطلب كاملاً عبر ميسر'
          : nextPaymentStatus === 'partially_refunded'
            ? 'تم استرجاع جزء من مبلغ الطلب عبر ميسر'
            : 'عملية الدفع عبر ميسر قيد المعالجة';
    tx.update(orderRef(params.orgId, params.orderId), {
      paymentStatus: nextPaymentStatus,
      paymentMethod: 'moyasar',
      paymentProvider: 'moyasar',
      paymentId,
      paymentMode: params.mode,
      amountHalalas: params.expectedAmountHalalas,
      refundedHalalas,
      refundedAmount: round2(refundedHalalas / 100),
      paymentVerifiedAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      timeline: [...timeline, {
        status: asString(order.status, 'new'),
        timestamp: new Date().toISOString(),
        actorName: 'ميسر',
        actorRole: 'customer',
        note,
      }],
    });
    const attemptId = asString(order.paymentAttemptId);
    if (attemptId) {
      tx.set(attemptRef(params.orgId, attemptId), {
        status: nextPaymentStatus,
        paymentId,
        providerStatus: verifiedPayment.status,
        refundedHalalas,
        updatedAt: FieldValue.serverTimestamp(),
      }, { merge: true });
    }
  });
  return { paymentStatus: nextPaymentStatus, duplicate };
}

export const saveMoyasarSecret = onCall(callableOptions, async (request) => {
  const data = (request.data ?? {}) as Raw;
  const orgId = cleanText(data.orgId, 'المؤسسة', 128);
  const { uid } = await requireOrgManager(request, orgId);
  const mode: PaymentMode = data.mode === 'live' ? 'live' : data.mode === 'test' ? 'test' : fail('invalid-argument', 'وضع بوابة الدفع غير صالح.');
  const secretKey = validateSecretKey(data.secretKey, mode);
  const webhookToken = cleanText(data.webhookToken, 'رمز Webhook', 256, false);
  if (webhookToken && webhookToken.length < 16) {
    fail('invalid-argument', 'رمز Webhook قصير؛ اختر رمزاً سرياً من 16 حرفاً على الأقل.');
  }
  const existing = await loadOrgSecret(orgId).catch(() => null);
  const finalWebhookToken = webhookToken || existing?.webhookToken || '';
  if (!finalWebhookToken) {
    fail('invalid-argument', 'أدخل رمز Webhook الذي ستضعه في إعدادات ميسر، من 16 حرفاً على الأقل.');
  }
  const encrypted = encryptValue(
    JSON.stringify({ secretKey, webhookToken: finalWebhookToken }),
    encryptionKey.value(),
    `metjar-payment-secret:${orgId}`
  );
  await secretRef(orgId).set({
    orgId,
    provider: 'moyasar',
    mode,
    encrypted,
    webhookConfigured: true,
    updatedByUid: uid,
    updatedAt: FieldValue.serverTimestamp(),
  });
  return { configured: true, mode, webhookConfigured: true };
});

export const getMoyasarServerStatus = onCall(callableOptions, async (request) => {
  const data = (request.data ?? {}) as Raw;
  const orgId = cleanText(data.orgId, 'المؤسسة', 128);
  await requireOrgManager(request, orgId);
  const secret = await loadOrgSecret(orgId).catch(() => null);
  return {
    configured: Boolean(secret),
    mode: secret?.mode ?? null,
    webhookConfigured: Boolean(secret?.webhookToken),
    updatedAt: secret?.updatedAt ?? null,
  };
});

export const createMoyasarPayment = onCall(callableOptions, async (request) => {
  const data = (request.data ?? {}) as Raw;
  const orgId = cleanText(data.orgId, 'المؤسسة', 128);
  if (!isValidId(orgId)) fail('invalid-argument', 'معرف المؤسسة غير صالح.');
  const { uid, user } = await requireCheckoutCustomer(request, orgId);
  const branchId = cleanText(data.branchId, 'الفرع', 128);
  const storeSlug = cleanText(data.storeSlug, 'المتجر', 128);
  const fulfillmentType = data.fulfillmentType === 'delivery' ? 'delivery' : data.fulfillmentType === 'pickup' ? 'pickup' : fail('invalid-argument', 'نوع الاستلام غير صالح.');
  const customerName = cleanText(data.customerName, 'اسم العميل', 120);
  const customerPhone = cleanText(data.customerPhone, 'رقم الجوال', 32);
  const customerAddress = cleanText(data.customerAddress, 'عنوان التوصيل', 500, fulfillmentType === 'delivery');
  const notes = cleanText(data.notes, 'ملاحظات الطلب', 1000, false);
  const idempotencyKey = cleanText(data.idempotencyKey, 'مفتاح إتمام الطلب', 128);
  const cartItems = asArray<Raw>(data.cartItems).map((item) => ({
    productId: asString(item.productId),
    quantity: asNumber(item.quantity),
    selectedOptionChoices: (item.selectedOptionChoices ?? {}) as Record<string, string | string[]>,
    selectedAddonIds: (item.selectedAddonIds ?? {}) as Record<string, string[]>,
  }));
  const fingerprint = requestFingerprint({
    orgId, branchId, storeSlug, fulfillmentType, customerName, customerPhone,
    customerAddress, notes, cartItems,
  });

  const { org, store } = await loadOrgAndStore(orgId);
  if (store.slug !== storeSlug) fail('invalid-argument', 'رابط المتجر لا يطابق المؤسسة.');
  if (subscriptionLocked(org)) {
    fail('failed-precondition', 'هذا المتجر مغلق تحت التعليق لانتهاء اشتراكه؛ لا تُقبل طلبات جديدة حتى التجديد.');
  }
  const gateway = decodeGatewayConfig(store.moyasarAccountLabel);
  if (!gateway?.enabled || !validatePublishableKey(gateway.publishableKey, gateway.mode)) {
    fail('failed-precondition', 'الدفع الإلكتروني غير مفعّل لهذا المتجر؛ المتاح الدفع عند الاستلام.');
  }
  const secret = await loadOrgSecret(orgId);
  if (!secret || secret.mode !== gateway.mode) {
    fail('failed-precondition', 'بوابة دفع المؤسسة غير مكتملة الربط خادمياً.');
  }

  const [branches, products, optionGroups, addonGroups, overrides, offers] = await Promise.all([
    loadCollection(orgId, 'branches'),
    loadCollection(orgId, 'products'),
    loadCollection(orgId, 'optionGroups'),
    loadCollection(orgId, 'addonGroups'),
    loadCollection(orgId, 'branchOverrides'),
    loadCollection(orgId, 'offers'),
  ]);
  const branch = branches.find((b) => b.id === branchId);
  if (!branch || branch.status !== 'open') fail('failed-precondition', 'الفرع المختار مغلق أو غير متاح.');
  const priced = repriceOrder({
    orgId, branch, branches, fulfillmentType, cartItems,
    products, optionGroups, addonGroups, overrides, offers,
  });
  const currency = asString(org.currency, 'SAR').toUpperCase() || 'SAR';
  if (currency !== 'SAR') fail('failed-precondition', 'بوابة ميسر مهيأة للريال السعودي SAR حالياً.');

  const orderId = orderDocumentId(uid, idempotencyKey);
  const orderNumber = orderNumberForDocumentId(orderId);
  const nowIso = new Date().toISOString();
  let attemptId = '';
  let existingIntent: Raw | null = null;

  await db().runTransaction(async (tx) => {
    const existingSnap = await tx.get(orderRef(orgId, orderId));
    if (existingSnap.exists) {
      const existing = existingSnap.data() as Raw;
      if (existing.customerUid !== uid || existing.idempotencyKey !== idempotencyKey) {
        fail('already-exists', 'تعارض في معرف الطلب؛ حدّث الصفحة وحاول مجدداً.');
      }
      if (existing.paymentRequestFingerprint && existing.paymentRequestFingerprint !== fingerprint) {
        fail('already-exists', 'غيّرت السلة بعد بدء الدفع؛ أكمل الطلب الحالي أو ابدأ طلباً جديداً.');
      }
      if (existing.paymentStatus === 'paid_verified') {
        existingIntent = { alreadyPaid: true, orderId, orderNumber: existing.orderNumber };
        return;
      }
      const previousAttemptId = asString(existing.paymentAttemptId);
      if (previousAttemptId) {
        const attemptSnap = await tx.get(attemptRef(orgId, previousAttemptId));
        if (attemptSnap.exists) {
          const attempt = attemptSnap.data() as Raw;
          const expiresMs = Date.parse(asString(attempt.intentExpiresAt));
          if (attempt.status === 'intent_created' && attempt.intentId && attempt.encryptedClientSecret &&
              Number.isFinite(expiresMs) && expiresMs > Date.now() + 30_000) {
            existingIntent = {
              orderId,
              orderNumber: existing.orderNumber,
              attemptId: previousAttemptId,
              intentId: attempt.intentId,
              encryptedClientSecret: attempt.encryptedClientSecret,
              amountHalalas: attempt.amountHalalas,
              currency: attempt.currency,
              publishableKey: gateway.publishableKey,
              mode: gateway.mode,
              callbackUrl: publicStoreUrl(storeSlug, orgId, orderId),
            };
            return;
          }
          if (attempt.status === 'creating') {
            fail('already-exists', 'جارٍ تجهيز عملية الدفع؛ انتظر لحظات ثم حاول مجدداً.');
          }
        }
      }
      attemptId = `${orderId}_${Date.now().toString(36)}`;
      tx.create(attemptRef(orgId, attemptId), {
        orgId, orderId, customerUid: uid, status: 'creating',
        amountHalalas: priced.amountHalalas, currency, mode: gateway.mode,
        requestFingerprint: fingerprint,
        createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
      });
      tx.update(orderRef(orgId, orderId), {
        paymentStatus: 'pending_gateway', paymentMethod: 'moyasar',
        paymentProvider: 'moyasar', paymentMode: gateway.mode,
        paymentAttemptId: attemptId, amountHalalas: priced.amountHalalas,
        paymentRequestFingerprint: fingerprint,
        updatedAt: FieldValue.serverTimestamp(),
      });
      return;
    }

    attemptId = `${orderId}_1`;
    tx.create(attemptRef(orgId, attemptId), {
      orgId, orderId, customerUid: uid, status: 'creating',
      amountHalalas: priced.amountHalalas, currency, mode: gateway.mode,
      requestFingerprint: fingerprint,
      createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    });
    tx.create(orderRef(orgId, orderId), {
      orgId,
      storeSlug,
      branchId,
      branchName: asString(branch.name),
      customerId: uid,
      customerUid: uid,
      customerName,
      customerPhone,
      customerAddress,
      fulfillmentType,
      items: priced.items,
      subtotal: priced.subtotal,
      discountTotal: priced.discountTotal,
      deliveryFee: priced.deliveryFee,
      grandTotal: priced.grandTotal,
      status: 'new',
      paymentStatus: 'pending_gateway',
      paymentMethod: 'moyasar',
      paymentProvider: 'moyasar',
      paymentMode: gateway.mode,
      paymentAttemptId: attemptId,
      amountHalalas: priced.amountHalalas,
      refundedHalalas: 0,
      refundedAmount: 0,
      paymentRequestFingerprint: fingerprint,
      notes,
      idempotencyKey,
      orderNumber,
      createdAt: FieldValue.serverTimestamp(),
      updatedAt: FieldValue.serverTimestamp(),
      timeline: [{
        status: 'new', timestamp: nowIso, actorName: customerName, actorRole: 'customer',
        note: 'تم إنشاء الطلب خادمياً بعد إعادة تسعير السلة، وبانتظار الدفع عبر ميسر',
      }],
    });
  });

  if (existingIntent) {
    if ((existingIntent as Raw).alreadyPaid) return existingIntent;
    const intent = existingIntent as Raw;
    return {
      ...intent,
      clientSecret: decryptValue(intent.encryptedClientSecret as EncryptedValue, encryptionKey.value(), `metjar-payment-intent:${orgId}:${orderId}`),
      encryptedClientSecret: undefined,
    };
  }

  const callbackUrl = publicStoreUrl(storeSlug, orgId, orderId);
  try {
    const intent = await new MoyasarClient(secret.secretKey).createPaymentIntent({
      amountHalalas: priced.amountHalalas,
      currency,
      description: `طلب مِتجار ${orderNumber} — ${asString(store.name)}`,
      callbackUrl,
      metadata: {
        metjar_org_id: orgId,
        metjar_order_id: orderId,
        metjar_order_number: orderNumber,
        metjar_customer_uid: uid,
        metjar_attempt_id: attemptId,
      },
    });
    const intentId = cleanText(intent.id, 'معرف نية دفع ميسر', 128);
    const clientSecret = cleanText(intent.client_secret, 'سر نية دفع ميسر', 512);
    if (!clientSecret.startsWith('pi_secret_')) throw new Error('استجابة ميسر غير صالحة.');
    const expiresAt = asString(intent.expires_at) || new Date(Date.now() + 60 * 60 * 1000).toISOString();
    await attemptRef(orgId, attemptId).set({
      status: 'intent_created',
      intentId,
      encryptedClientSecret: encryptValue(clientSecret, encryptionKey.value(), `metjar-payment-intent:${orgId}:${orderId}`),
      intentExpiresAt: expiresAt,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });
    return {
      orderId, orderNumber, attemptId, intentId, clientSecret,
      amountHalalas: priced.amountHalalas, currency,
      publishableKey: gateway.publishableKey, mode: gateway.mode, callbackUrl,
      grandTotal: priced.grandTotal,
    };
  } catch (error) {
    await attemptRef(orgId, attemptId).set({
      status: 'failed_to_create',
      failureCode: error instanceof MoyasarError ? error.code || String(error.status) : 'internal',
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true }).catch(() => undefined);
    if (error instanceof MoyasarError) fail('unavailable', error.message);
    throw error;
  }
});

export const verifyMoyasarPayment = onCall(callableOptions, async (request) => {
  const data = (request.data ?? {}) as Raw;
  const orgId = cleanText(data.orgId, 'المؤسسة', 128);
  const paymentId = cleanText(data.paymentId, 'معرف عملية ميسر', 128);
  const { uid, token } = authOf(request);
  const secret = await loadOrgSecret(orgId);
  if (!secret) fail('failed-precondition', 'بوابة دفع المؤسسة غير مكتملة الربط خادمياً.');
  const payment = await new MoyasarClient(secret.secretKey).fetchPayment(paymentId);
  const metadata = (payment.metadata ?? {}) as Raw;
  const orderId = cleanText(metadata.metjar_order_id, 'طلب عملية ميسر', 128);
  if (asString(metadata.metjar_org_id) !== orgId) fail('permission-denied', 'عملية ميسر لا تخص هذه المؤسسة.');
  const orderSnap = await orderRef(orgId, orderId).get();
  if (!orderSnap.exists) fail('not-found', 'الطلب غير موجود.');
  const order = orderSnap.data() as Raw;
  const user = await userDoc(uid);
  const allowed = order.customerUid === uid ||
    (user?.isActive === true && user.role === 'organization_manager' && user.organizationId === orgId) ||
    await isPlatformAdmin(uid, token);
  if (!allowed) fail('permission-denied', 'لا تملك صلاحية التحقق من هذا الطلب.');
  const result = await applyVerifiedPayment({
    orgId, orderId, payment,
    expectedAmountHalalas: asNumber(order.amountHalalas) || Math.round(asNumber(order.grandTotal) * 100),
    currency: 'SAR', mode: secret.mode,
  });
  return { orderId, orderNumber: order.orderNumber, paymentStatus: result.paymentStatus };
});

export const refundMoyasarPayment = onCall(callableOptions, async (request) => {
  const data = (request.data ?? {}) as Raw;
  const orgId = cleanText(data.orgId, 'المؤسسة', 128);
  const orderId = cleanText(data.orderId, 'الطلب', 128);
  const reason = cleanText(data.reason, 'سبب الاسترجاع', 500, false);
  const refundKey = cleanText(data.idempotencyKey, 'مفتاح الاسترجاع', 128);
  const { uid } = await requireOrgManager(request, orgId);
  const orderSnap = await orderRef(orgId, orderId).get();
  if (!orderSnap.exists) fail('not-found', 'الطلب غير موجود.');
  const order = orderSnap.data() as Raw;
  if (!['paid_verified', 'partially_refunded'].includes(order.paymentStatus) || !order.paymentId) {
    fail('failed-precondition', 'لا يمكن استرجاع طلب غير مدفوع إلكترونياً.');
  }
  const paidHalalas = asNumber(order.amountHalalas) || Math.round(asNumber(order.grandTotal) * 100);
  const amountHalalas = refundAmountHalalas({
    amountSar: data.amountSar,
    paidHalalas,
    alreadyRefundedHalalas: asNumber(order.refundedHalalas),
  });
  const refundAttemptId = `refund_${orderId}_${refundKey.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48)}`.slice(0, 128);
  const refundRef = db().collection('organizations').doc(orgId).collection('paymentRefunds').doc(refundAttemptId);
  let alreadyDone = false;
  await db().runTransaction(async (tx) => {
    const existing = await tx.get(refundRef);
    if (existing.exists) {
      const refund = existing.data() as Raw;
      if (refund.amountHalalas !== amountHalalas) fail('already-exists', 'مفتاح استرجاع مستخدم بمبلغ مختلف.');
      if (refund.status === 'completed') alreadyDone = true;
      else if (refund.status === 'processing') fail('already-exists', 'الاسترجاع قيد المعالجة؛ تحقق من حالة الطلب بعد لحظات.');
      else tx.update(refundRef, { status: 'processing', updatedAt: FieldValue.serverTimestamp() });
      return;
    }
    tx.create(refundRef, {
      orgId, orderId, paymentId: order.paymentId, amountHalalas, reason,
      requestedByUid: uid, status: 'processing',
      createdAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp(),
    });
  });
  if (alreadyDone) return { orderId, paymentStatus: order.paymentStatus, duplicate: true };

  const secret = await loadOrgSecret(orgId);
  if (!secret) fail('failed-precondition', 'بوابة دفع المؤسسة غير مكتملة الربط خادمياً.');
  try {
    const client = new MoyasarClient(secret.secretKey);
    await client.refundPayment(asString(order.paymentId), amountHalalas);
    const payment = await client.fetchPayment(asString(order.paymentId));
    const result = await applyVerifiedPayment({
      orgId, orderId, payment, expectedAmountHalalas: paidHalalas,
      currency: 'SAR', mode: secret.mode,
    });
    await refundRef.set({ status: 'completed', completedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    return { orderId, paymentStatus: result.paymentStatus, refundedHalalas: asNumber(payment.refunded) };
  } catch (error) {
    await refundRef.set({
      status: 'failed',
      failureCode: error instanceof MoyasarError ? error.code || String(error.status) : 'internal',
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true }).catch(() => undefined);
    if (error instanceof MoyasarError) fail('unavailable', error.message);
    throw error;
  }
});

export const moyasarWebhook = onRequest({
  region: REGION,
  secrets: [encryptionKey],
  timeoutSeconds: 60,
  memory: '512MiB',
  maxInstances: 10,
  concurrency: 20,
  cors: false,
}, async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ ok: false });
    return;
  }
  try {
    const body = (req.body ?? {}) as Raw;
    const eventId = cleanText(body.id, 'معرف حدث ميسر', 128);
    const type = asString(body.type);
    const payment = (body.data ?? {}) as Raw;
    const metadata = (payment.metadata ?? {}) as Raw;
    const orgId = cleanText(metadata.metjar_org_id, 'مؤسسة حدث ميسر', 128);
    const orderId = cleanText(metadata.metjar_order_id, 'طلب حدث ميسر', 128);
    const paymentId = cleanText(payment.id, 'عملية حدث ميسر', 128);
    if (!type.startsWith('payment_')) {
      res.status(200).json({ ok: true, ignored: true });
      return;
    }
    const secret = await loadOrgSecret(orgId);
    if (!secret || !constantTimeEqual(body.secret_token, secret.webhookToken)) {
      res.status(401).json({ ok: false });
      return;
    }
    if (typeof body.live === 'boolean' && body.live !== (secret.mode === 'live')) {
      res.status(400).json({ ok: false });
      return;
    }
    const orderSnap = await orderRef(orgId, orderId).get();
    if (!orderSnap.exists) {
      res.status(404).json({ ok: false });
      return;
    }
    const order = orderSnap.data() as Raw;
    // Never trust the webhook payload alone: fetch the payment from
    // Moyasar with the organization's secret key and verify amount,
    // currency and metadata before changing the order.
    const fetched = await new MoyasarClient(secret.secretKey).fetchPayment(paymentId);
    const result = await applyVerifiedPayment({
      orgId, orderId, payment: fetched,
      expectedAmountHalalas: asNumber(order.amountHalalas) || Math.round(asNumber(order.grandTotal) * 100),
      currency: 'SAR', mode: secret.mode, eventId,
    });
    res.status(200).json({ ok: true, duplicate: result.duplicate, paymentStatus: result.paymentStatus });
  } catch (error) {
    const status = error instanceof MoyasarError ? 503 : 400;
    res.status(status).json({ ok: false });
  }
});
