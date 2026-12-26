import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from 'node:crypto';

export type PaymentMode = 'test' | 'live';
export type Raw = Record<string, any>;

export const SUBSCRIPTION_FEATURE_START_MS = Date.parse('2026-12-26T15:52:00.000Z');
export const TRIAL_MS = 15 * 24 * 60 * 60 * 1000;

export const asString = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;
export const asNumber = (value: unknown, fallback = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? value : fallback;
export const asBool = (value: unknown, fallback = false): boolean =>
  typeof value === 'boolean' ? value : fallback;
export const asArray = <T = any>(value: unknown): T[] => (Array.isArray(value) ? value : []);
export const round2 = (value: number): number => Math.round((value + Number.EPSILON) * 100) / 100;

export function timestampToIso(value: unknown): string {
  if (!value) return new Date(0).toISOString();
  if (typeof value === 'string') {
    const ms = Date.parse(value);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : new Date(0).toISOString();
  }
  if (value instanceof Date) return value.toISOString();
  const anyValue = value as any;
  if (typeof anyValue.toDate === 'function') return anyValue.toDate().toISOString();
  if (typeof anyValue.seconds === 'number') return new Date(anyValue.seconds * 1000).toISOString();
  if (typeof anyValue._seconds === 'number') return new Date(anyValue._seconds * 1000).toISOString();
  return new Date(0).toISOString();
}

export function timestampToMs(value: unknown): number {
  const ms = Date.parse(timestampToIso(value));
  return Number.isFinite(ms) ? ms : 0;
}

export function isValidId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(value);
}

export function cleanText(value: unknown, label: string, max: number, required = true): string {
  const text = asString(value).trim();
  if (required && !text) throw new Error(`${label} مطلوب.`);
  if (text.length > max) throw new Error(`${label} طويل جداً.`);
  return text;
}

export function validateSecretKey(key: unknown, mode: PaymentMode): string {
  const clean = asString(key).trim();
  const prefix = mode === 'test' ? 'sk_test_' : 'sk_live_';
  if (!clean.startsWith(prefix) || clean.length < prefix.length + 8 || /\s/.test(clean)) {
    throw new Error(
      mode === 'test'
        ? 'المفتاح السري الاختباري يجب أن يبدأ بـ sk_test_ كما يظهر في لوحة ميسر.'
        : 'المفتاح السري الحقيقي يجب أن يبدأ بـ sk_live_ كما يظهر في لوحة ميسر.'
    );
  }
  return clean;
}

export function validatePublishableKey(key: unknown, mode: PaymentMode): boolean {
  const clean = asString(key).trim();
  const prefix = mode === 'test' ? 'pk_test_' : 'pk_live_';
  return clean.startsWith(prefix) && clean.length >= prefix.length + 8 && !/\s/.test(clean);
}

export interface GatewayConfig {
  enabled: boolean;
  mode: PaymentMode;
  publishableKey: string;
}

/** Store config is compactly encoded in moyasarAccountLabel by the web app. */
export function decodeGatewayConfig(label: unknown): GatewayConfig | null {
  const text = asString(label);
  if (!text.startsWith('pay1:')) return null;
  const [, mode, enabled, ...rest] = text.split(':');
  if (mode !== 'test' && mode !== 'live') return null;
  return { mode, enabled: enabled === '1', publishableKey: rest.join(':') };
}

export function subscriptionLocked(org: Raw, now = new Date()): boolean {
  if (org.status !== 'active') return true;
  let endsMs = org.subscriptionEndsAt ? timestampToMs(org.subscriptionEndsAt) : 0;
  if (!endsMs) {
    const createdMs = timestampToMs(org.createdAt);
    if (createdMs >= SUBSCRIPTION_FEATURE_START_MS) endsMs = createdMs + TRIAL_MS;
    else return false; // Legacy organizations are never locked retroactively.
  }
  return endsMs <= now.getTime();
}

function masterKeyBytes(masterKey: string): Buffer {
  const trimmed = masterKey.trim();
  const decoded = Buffer.from(trimmed, 'base64');
  if (decoded.length === 32 && decoded.toString('base64').replace(/=+$/, '') === trimmed.replace(/=+$/, '')) {
    return decoded;
  }
  // A long passphrase is also accepted and stretched with SHA-256. The
  // activation guide recommends a generated base64 32-byte key.
  if (trimmed.length < 32) {
    throw new Error('مفتاح تشفير خادم الدفع غير مهيأ بصورة آمنة.');
  }
  return createHash('sha256').update(trimmed, 'utf8').digest();
}

export interface EncryptedValue {
  version: 1;
  algorithm: 'aes-256-gcm';
  iv: string;
  tag: string;
  ciphertext: string;
}

/**
 * Per-organization Moyasar secrets are encrypted with AES-256-GCM before
 * they reach Firestore. The master key itself lives only in Secret
 * Manager; client rules deny every read/write of paymentSecrets.
 */
export function encryptValue(plaintext: string, masterKey: string, aad: string): EncryptedValue {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', masterKeyBytes(masterKey), iv);
  cipher.setAAD(Buffer.from(aad, 'utf8'));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return {
    version: 1,
    algorithm: 'aes-256-gcm',
    iv: iv.toString('base64'),
    tag: cipher.getAuthTag().toString('base64'),
    ciphertext: ciphertext.toString('base64'),
  };
}

export function decryptValue(value: EncryptedValue, masterKey: string, aad: string): string {
  if (!value || value.version !== 1 || value.algorithm !== 'aes-256-gcm') {
    throw new Error('بيانات سر بوابة الدفع غير صالحة.');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    masterKeyBytes(masterKey),
    Buffer.from(value.iv, 'base64')
  );
  decipher.setAAD(Buffer.from(aad, 'utf8'));
  decipher.setAuthTag(Buffer.from(value.tag, 'base64'));
  return Buffer.concat([
    decipher.update(Buffer.from(value.ciphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8');
}

export function constantTimeEqual(a: unknown, b: unknown): boolean {
  const left = Buffer.from(asString(a), 'utf8');
  const right = Buffer.from(asString(b), 'utf8');
  if (!left.length || left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export function sanitizeIdPart(value: string): string {
  return value.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
}

export function orderDocumentId(customerUid: string, idempotencyKey: string): string {
  const uid = sanitizeIdPart(customerUid);
  const key = sanitizeIdPart(idempotencyKey);
  if (!uid || !key) throw new Error('مفتاح إتمام الطلب غير صالح؛ حدّث الصفحة وحاول مجدداً.');
  return `ord_${uid}_${key}`.slice(0, 128);
}

export function orderNumberForDocumentId(documentId: string): string {
  const hash = (seed: number): string => {
    let h = seed;
    for (let i = 0; i < documentId.length; i += 1) {
      h ^= documentId.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(36).toUpperCase().padStart(4, '0').slice(-4);
  };
  return `MJ-${hash(0x811c9dc5)}${hash(0x01000193)}`;
}

export function requestFingerprint(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}

export function sarToHalalas(amountSar: number): number {
  const halalas = Math.round(round2(amountSar) * 100);
  if (!Number.isSafeInteger(halalas) || halalas < 100) {
    throw new Error('الحد الأدنى للدفع الإلكتروني عبر ميسر هو ريال واحد.');
  }
  return halalas;
}

export interface CartSelectionInput {
  productId: string;
  quantity: number;
  selectedOptionChoices: Record<string, string | string[]>;
  selectedAddonIds: Record<string, string[]>;
}

export interface PricedOrder {
  items: Raw[];
  subtotal: number;
  discountTotal: number;
  deliveryFee: number;
  grandTotal: number;
  amountHalalas: number;
}

function selectionBounds(group: Raw, kind: 'option' | 'addon'): { min: number; max: number } {
  const rawMin = typeof group.minSelect === 'number' ? Math.floor(group.minSelect) : kind === 'option' && group.required ? 1 : 0;
  const min = Math.max(0, rawMin, kind === 'option' && group.required ? 1 : 0);
  const rawMax = typeof group.maxSelect === 'number' ? Math.floor(group.maxSelect) : kind === 'option' ? 1 : 0;
  return { min, max: rawMax > 0 ? rawMax : 0 };
}

function assertSelectionCount(kind: string, groupName: string, productName: string, count: number, bounds: { min: number; max: number }): void {
  if (count < bounds.min) throw new Error(`اختر ${bounds.min} على الأقل من ${kind} «${groupName}» لمنتج «${productName}».`);
  if (bounds.max > 0 && count > bounds.max) throw new Error(`اختر ${bounds.max} كحد أقصى من ${kind} «${groupName}» لمنتج «${productName}».`);
}

function offerValid(offer: Raw, branchId: string, now: Date): boolean {
  if (!offer.isActive) return false;
  if (offer.startDate) {
    const start = new Date(offer.startDate);
    if (!Number.isNaN(start.getTime()) && now < start) return false;
  }
  if (offer.endDate) {
    const end = new Date(offer.endDate);
    if (String(offer.endDate).length === 10) end.setHours(23, 59, 59, 999);
    if (!Number.isNaN(end.getTime()) && now > end) return false;
  }
  const branchIds = asArray<string>(offer.branchIds);
  return branchIds.length === 0 || branchIds.includes(branchId);
}

function applyOffer(offer: Raw, basePrice: number, extrasTotal: number): number {
  const value = Math.max(0, asNumber(offer.discountValue));
  const scope = offer.discountScope === 'base_and_options' ? 'base_and_options' : 'base_only';
  if (scope === 'base_only') {
    let discountedBase = basePrice;
    if (offer.discountType === 'percentage') discountedBase = basePrice * (1 - Math.min(100, value) / 100);
    else if (offer.discountType === 'fixed') discountedBase = Math.max(0, basePrice - value);
    else if (offer.discountType === 'special_price') discountedBase = Math.min(basePrice, value);
    return Math.max(0, discountedBase + extrasTotal);
  }
  const unitTotal = basePrice + extrasTotal;
  if (offer.discountType === 'percentage') return Math.max(0, unitTotal * (1 - Math.min(100, value) / 100));
  if (offer.discountType === 'fixed') return Math.max(0, unitTotal - value);
  return Math.max(0, Math.min(unitTotal, value));
}

export function primaryBranchId(branches: Raw[]): string | null {
  if (!branches.length) return null;
  return [...branches].sort((a, b) => {
    const byDate = timestampToIso(a.createdAt).localeCompare(timestampToIso(b.createdAt));
    return byDate || String(a.id).localeCompare(String(b.id));
  })[0].id;
}

/**
 * Authoritative repricing. Nothing monetary is accepted from the browser:
 * product, branch override, option, add-on, offer and delivery fee all
 * come from Firestore documents loaded by the function.
 */
export function repriceOrder(params: {
  orgId: string;
  branch: Raw;
  branches: Raw[];
  fulfillmentType: 'pickup' | 'delivery';
  cartItems: CartSelectionInput[];
  products: Raw[];
  optionGroups: Raw[];
  addonGroups: Raw[];
  overrides: Raw[];
  offers: Raw[];
  now?: Date;
}): PricedOrder {
  const now = params.now ?? new Date();
  if (!Array.isArray(params.cartItems) || params.cartItems.length === 0 || params.cartItems.length > 50) {
    throw new Error('السلة فارغة أو كبيرة جداً.');
  }
  if (params.fulfillmentType === 'delivery' && !params.branch.supportsDelivery) {
    throw new Error('هذا الفرع لا يدعم التوصيل.');
  }
  if (params.fulfillmentType === 'pickup' && params.branch.supportsPickup === false) {
    throw new Error('هذا الفرع لا يدعم الاستلام.');
  }

  const items: Raw[] = [];
  let subtotal = 0;
  let discountTotal = 0;
  const branchIsPrimary = primaryBranchId(params.branches) === params.branch.id;

  for (const input of params.cartItems) {
    if (!isValidId(input?.productId)) throw new Error('منتج غير صالح في السلة.');
    const quantity = Math.floor(asNumber(input.quantity));
    if (quantity < 1 || quantity > 99) throw new Error('كمية منتج غير صالحة في السلة.');
    const product = params.products.find((p) => p.id === input.productId);
    if (!product) throw new Error('أحد منتجات السلة لم يعد موجوداً؛ حدّث السلة.');
    const optionGroupIds = [...new Set(asArray<string>(product.optionGroupIds))];
    const addonGroupIds = [...new Set(asArray<string>(product.addonGroupIds))];
    for (const groupId of Object.keys(input.selectedOptionChoices ?? {})) {
      if (!optionGroupIds.includes(groupId)) throw new Error('اختيار غير مرتبط بالمنتج في السلة.');
    }
    for (const groupId of Object.keys(input.selectedAddonIds ?? {})) {
      if (!addonGroupIds.includes(groupId)) throw new Error('إضافة غير مرتبطة بالمنتج في السلة.');
    }

    const selectedOptions: Raw[] = [];
    let optionsTotal = 0;
    for (const groupId of optionGroupIds) {
      const group = params.optionGroups.find((g) => g.id === groupId);
      if (!group) throw new Error('مجموعة خيارات منتج مفقودة من الكتالوج.');
      const raw = input.selectedOptionChoices?.[groupId];
      const choiceIds = raw === undefined ? [] : Array.isArray(raw) ? raw : [raw];
      if (new Set(choiceIds).size !== choiceIds.length) throw new Error('اختيار مكرر في السلة.');
      assertSelectionCount('خيارات', asString(group.name), asString(product.name), choiceIds.length, selectionBounds(group, 'option'));
      for (const choiceId of choiceIds) {
        const choice = asArray<Raw>(group.choices).find((c) => c.id === choiceId);
        if (!choice || !Number.isFinite(choice.priceDelta)) throw new Error('خيار منتج غير صالح في السلة.');
        selectedOptions.push({ groupName: asString(group.name), choiceLabel: asString(choice.label), priceDelta: round2(choice.priceDelta) });
        optionsTotal += choice.priceDelta;
      }
    }

    const selectedAddons: Raw[] = [];
    let addonsTotal = 0;
    for (const groupId of addonGroupIds) {
      const group = params.addonGroups.find((g) => g.id === groupId);
      if (!group) throw new Error('مجموعة إضافات منتج مفقودة من الكتالوج.');
      const itemIds = asArray<string>(input.selectedAddonIds?.[groupId]);
      if (new Set(itemIds).size !== itemIds.length) throw new Error('إضافة مكررة في السلة.');
      assertSelectionCount('إضافات', asString(group.name), asString(product.name), itemIds.length, selectionBounds(group, 'addon'));
      for (const itemId of itemIds) {
        const item = asArray<Raw>(group.items).find((i) => i.id === itemId);
        if (!item || !Number.isFinite(item.price) || item.price < 0) throw new Error('إضافة منتج غير صالحة في السلة.');
        selectedAddons.push({ groupName: asString(group.name), itemLabel: asString(item.label), price: round2(item.price) });
        addonsTotal += item.price;
      }
    }

    optionsTotal = round2(optionsTotal);
    addonsTotal = round2(addonsTotal);
    const extrasTotal = round2(optionsTotal + addonsTotal);
    const override = params.overrides.find((o) => o.branchId === params.branch.id && o.productId === product.id);
    const available = product.isVisibleInStore !== false && product.isAvailable !== false &&
      (override ? override.isAvailable === true : branchIsPrimary);
    if (!available) throw new Error(`منتج «${asString(product.name)}» غير متاح في هذا الفرع.`);
    const basePrice = override && typeof override.customPrice === 'number' && override.customPrice >= 0
      ? override.customPrice
      : asNumber(product.basePrice);
    if (!Number.isFinite(basePrice) || basePrice < 0) throw new Error('سعر منتج غير صالح في الكتالوج.');

    const unitPreDiscount = round2(basePrice + extrasTotal);
    let unitFinal = unitPreDiscount;
    for (const offer of params.offers) {
      if (!offerValid(offer, params.branch.id, now)) continue;
      const applies = offer.scopeType === 'all_products' ||
        ((offer.scopeType === 'product' || offer.scopeType === 'products_group') &&
          asArray<string>(offer.productIds).includes(product.id));
      if (!applies) continue;
      unitFinal = Math.min(unitFinal, round2(applyOffer(offer, basePrice, extrasTotal)));
    }
    const discountPerUnit = round2(Math.max(0, unitPreDiscount - unitFinal));
    const lineTotal = round2(unitFinal * quantity);
    subtotal += unitPreDiscount * quantity;
    discountTotal += discountPerUnit * quantity;
    items.push({
      productId: product.id,
      productName: asString(product.name),
      quantity,
      unitBasePrice: round2(basePrice),
      optionsTotal,
      addonsTotal,
      discountPerUnit,
      lineTotal,
      selectedOptions,
      selectedAddons,
    });
  }

  const roundedSubtotal = round2(subtotal);
  const roundedDiscount = round2(discountTotal);
  const deliveryFee = params.fulfillmentType === 'delivery'
    ? round2(Math.max(0, asNumber(params.branch.deliveryFee)))
    : 0;
  const grandTotal = round2(Math.max(0, roundedSubtotal - roundedDiscount + deliveryFee));
  return {
    items,
    subtotal: roundedSubtotal,
    discountTotal: roundedDiscount,
    deliveryFee,
    grandTotal,
    amountHalalas: sarToHalalas(grandTotal),
  };
}

export interface ExpectedPayment {
  orgId: string;
  orderId: string;
  amountHalalas: number;
  currency: string;
  mode: PaymentMode;
}

export function verifyMoyasarPayment(payment: Raw, expected: ExpectedPayment): {
  status: string;
  paid: boolean;
  failed: boolean;
  refundedHalalas: number;
} {
  const metadata = (payment.metadata ?? {}) as Raw;
  if (asString(metadata.metjar_org_id) !== expected.orgId ||
      asString(metadata.metjar_order_id) !== expected.orderId) {
    throw new Error('عملية ميسر لا تخص هذا الطلب.');
  }
  if (asNumber(payment.amount) !== expected.amountHalalas ||
      asString(payment.currency).toUpperCase() !== expected.currency.toUpperCase()) {
    throw new Error('مبلغ عملية ميسر أو عملتها لا يطابق الطلب.');
  }
  const status = asString(payment.status);
  return {
    status,
    paid: status === 'paid' || status === 'captured',
    failed: status === 'failed' || status === 'voided' || status === 'expired',
    refundedHalalas: Math.max(0, Math.floor(asNumber(payment.refunded))),
  };
}

export function refundAmountHalalas(input: {
  amountSar?: unknown;
  paidHalalas: number;
  alreadyRefundedHalalas: number;
}): number {
  const remaining = input.paidHalalas - input.alreadyRefundedHalalas;
  if (remaining <= 0) throw new Error('لا يوجد مبلغ متبقٍ للاسترجاع.');
  if (input.amountSar === undefined || input.amountSar === null || input.amountSar === '') return remaining;
  const amount = typeof input.amountSar === 'number' ? input.amountSar : Number(input.amountSar);
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('مبلغ الاسترجاع غير صالح.');
  const halalas = Math.round(round2(amount) * 100);
  if (halalas < 1 || halalas > remaining) throw new Error('مبلغ الاسترجاع أكبر من المبلغ المتبقي.');
  return halalas;
}
