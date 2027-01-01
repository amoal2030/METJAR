/**
 * POS cashier phase 3 (محمد 2026-12-29, final phase): shift drawer
 * expenses + Z closing with counted cash/card and variance, manual
 * customers with credit accounts, loyalty points, coupons (cashier
 * + storefront), profit/tax/least-selling/per-cashier reports,
 * manager PIN + cashier discount limit, invoice editor settings
 * (VAT/CR numbers, 58/80mm/A4, QR/tax toggles, welcome + return
 * policy), UI font/button scale, and the cashier-only permission.
 *
 * Storage honesty (published rules, no silent fakes):
 *  - Public-safe settings (invoice shape, VAT/CR, loyalty rates,
 *    discount limit, UI scale, coupon TERMS) ride in the store
 *    palette as `posJson`, the same map that already carries
 *    siteJson/designJson within the published rules. Coupon CODES
 *    never ride there: only a SHA-256 hash of the code, so a
 *    storefront visitor cannot enumerate usable codes from the
 *    public store document. The manager sees the code once, when
 *    creating it.
 *  - The manager PIN hash is private: it lives in the prepared
 *    `posPrivate` subcollection (manager writes, org staff read to
 *    verify) — never the public palette. Until محمد approves
 *    publishing those rules, the PIN falls back to THIS DEVICE
 *    only and the UI says so plainly. A client-side PIN is a
 *    deterrent/audit gate, not server security; the hash uses
 *    PBKDF2 with a per-org salt and a 6-digit minimum.
 *  - Loyalty earn/redeem and coupon use are recorded on the order
 *    itself (POS marker extras / a [loy:...] note on website
 *    orders), so balances and use counts are derived from real
 *    orders — no separate balance document to drift or forge
 *    quietly. Earn counts once the invoice is completed (a credit
 *    invoice earns when settled); redeem counts from the sale
 *    unless cancelled.
 *  - Shift expenses ride in the device shift (the drawer is
 *    physical); the closed Z record is saved to the prepared
 *    `shifts` subcollection best-effort — a denial never blocks
 *    closing the drawer, and the printed Z is the paper truth.
 */
import { parsePosMarker, productCost } from './groceryPos';
import type { Order, Product, StaffPermissionKey, UserRole } from '../types/metjar';

const round2 = (n: number): number => Math.round(n * 100) / 100;

/* ---------------- Settings (palette.posJson) ---------------- */

export type InvoicePaperSize = '58' | '80' | 'a4';

export interface PosCoupon {
  id: string;
  /** Manager-chosen name shown in lists, e.g. «خصم الافتتاح». */
  label: string;
  /** SHA-256 hex of the normalized code; the code itself is never stored. */
  codeHash: string;
  type: 'percent' | 'fixed';
  value: number;
  /** Minimum net subtotal (after offers) in SAR; 0 = no minimum. */
  minSubtotal: number;
  /** 0 = unlimited. Uses are counted from real orders. */
  maxUses: number;
  /** YYYY-MM-DD, '' = open. */
  startDate: string;
  endDate: string;
  isActive: boolean;
  createdAt: string;
}

export interface PosSettings {
  /** الرقم الضريبي (VAT registration number), shown on the invoice. */
  vatNumber: string;
  /** السجل التجاري (commercial registration), shown on the invoice. */
  crNumber: string;
  invoiceSize: InvoicePaperSize;
  showQr: boolean;
  showTax: boolean;
  welcomeMessage: string;
  returnPolicy: string;
  /** Cashier manual-discount limit, % of the net; above it needs the manager PIN. */
  discountLimitPercent: number;
  loyaltyEnabled: boolean;
  /** Points earned per 1 SAR actually paid. */
  loyaltyEarnPerSar: number;
  /** SAR value of one point when redeemed. */
  loyaltyRedeemSarPerPoint: number;
  loyaltyMinRedeemPoints: number;
  coupons: PosCoupon[];
  /** Cashier screen scale, 0.85–1.4. */
  uiFontScale: number;
  uiButtonScale: number;
  /** Google review link the org sets; '' = no review ask. */
  googleReviewUrl: string;
}

export const DEFAULT_POS_SETTINGS: PosSettings = {
  vatNumber: '',
  crNumber: '',
  invoiceSize: '80',
  showQr: true,
  showTax: true,
  welcomeMessage: 'شكراً لزيارتكم',
  returnPolicy: '',
  discountLimitPercent: 10,
  loyaltyEnabled: false,
  loyaltyEarnPerSar: 1,
  loyaltyRedeemSarPerPoint: 0.05,
  loyaltyMinRedeemPoints: 100,
  coupons: [],
  uiFontScale: 1,
  uiButtonScale: 1,
  googleReviewUrl: '',
};

const clamp = (n: unknown, min: number, max: number, fallback: number): number => {
  const v = typeof n === 'number' && Number.isFinite(n) ? n : fallback;
  return Math.min(max, Math.max(min, v));
};
const str = (v: unknown, max: number): string =>
  typeof v === 'string' ? v.slice(0, max) : '';

export function normalizePosSettings(raw: Partial<PosSettings> | null | undefined): PosSettings {
  const d = DEFAULT_POS_SETTINGS;
  if (!raw || typeof raw !== 'object') return { ...d, coupons: [] };
  const coupons = (Array.isArray(raw.coupons) ? raw.coupons : [])
    .filter((c): c is PosCoupon => Boolean(c) && typeof c === 'object' &&
      typeof c.id === 'string' && typeof c.codeHash === 'string' && c.codeHash.length >= 32)
    .slice(0, 100)
    .map((c) => ({
      id: c.id.slice(0, 64),
      label: str(c.label, 80) || 'كوبون',
      codeHash: c.codeHash.slice(0, 128),
      type: c.type === 'fixed' ? 'fixed' as const : 'percent' as const,
      value: clamp(c.value, 0, c.type === 'fixed' ? 100000 : 100, 0),
      minSubtotal: clamp(c.minSubtotal, 0, 1000000, 0),
      maxUses: Math.floor(clamp(c.maxUses, 0, 1000000, 0)),
      startDate: /^\d{4}-\d{2}-\d{2}$/.test(c.startDate ?? '') ? c.startDate : '',
      endDate: /^\d{4}-\d{2}-\d{2}$/.test(c.endDate ?? '') ? c.endDate : '',
      isActive: c.isActive !== false,
      createdAt: str(c.createdAt, 64),
    }));
  return {
    vatNumber: str(raw.vatNumber, 32),
    crNumber: str(raw.crNumber, 32),
    invoiceSize: raw.invoiceSize === '58' || raw.invoiceSize === 'a4' ? raw.invoiceSize : '80',
    showQr: raw.showQr !== false,
    showTax: raw.showTax !== false,
    welcomeMessage: str(raw.welcomeMessage, 200) || d.welcomeMessage,
    returnPolicy: str(raw.returnPolicy, 500),
    discountLimitPercent: clamp(raw.discountLimitPercent, 0, 100, d.discountLimitPercent),
    loyaltyEnabled: raw.loyaltyEnabled === true,
    loyaltyEarnPerSar: clamp(raw.loyaltyEarnPerSar, 0, 100, d.loyaltyEarnPerSar),
    loyaltyRedeemSarPerPoint: clamp(raw.loyaltyRedeemSarPerPoint, 0, 100, d.loyaltyRedeemSarPerPoint),
    loyaltyMinRedeemPoints: Math.floor(clamp(raw.loyaltyMinRedeemPoints, 0, 1000000, d.loyaltyMinRedeemPoints)),
    coupons,
    uiFontScale: clamp(raw.uiFontScale, 0.85, 1.4, 1),
    uiButtonScale: clamp(raw.uiButtonScale, 0.85, 1.4, 1),
    googleReviewUrl: typeof raw.googleReviewUrl === 'string' && /^https:\/\//.test(raw.googleReviewUrl) ? raw.googleReviewUrl.slice(0, 500) : '',
  };
}

export function encodePosSettings(settings: PosSettings): string {
  return JSON.stringify(normalizePosSettings(settings));
}

export function decodePosSettings(encoded: string | null | undefined): PosSettings {
  if (!encoded) return normalizePosSettings(null);
  try {
    return normalizePosSettings(JSON.parse(encoded) as Partial<PosSettings>);
  } catch {
    return normalizePosSettings(null);
  }
}

/* ---------------- Coupons ---------------- */

/** Codes are case/space-insensitive; Arabic-Indic digits fold too. */
export function normalizeCouponCode(code: string): string {
  return (code ?? '')
    .replace(/[٠-٩]/g, (ch) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch)))
    .replace(/[\s-]/g, '')
    .toUpperCase()
    .slice(0, 32);
}

export async function hashCouponCode(code: string): Promise<string> {
  const bytes = new TextEncoder().encode(`metjar-coupon:${normalizeCouponCode(code)}`);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Arabic validation error or '' for a new coupon form. */
export function couponFormError(params: {
  code: string; type: 'percent' | 'fixed'; value: number;
  startDate: string; endDate: string;
}): string {
  if (normalizeCouponCode(params.code).length < 4) {
    return 'كود الكوبون قصير؛ اكتبه 4 أحرف أو أرقام على الأقل، والأفضل 8 حتى لا يُخمَّن.';
  }
  if (!Number.isFinite(params.value) || params.value <= 0) return 'اكتب قيمة الخصم أكبر من صفر.';
  if (params.type === 'percent' && params.value > 100) return 'نسبة الخصم لا تتجاوز 100٪.';
  if (params.startDate && params.endDate && params.endDate < params.startDate) {
    return 'تاريخ نهاية الكوبون قبل بدايته؛ راجعهما.';
  }
  return '';
}

/** Random readable code for the «ولّد كوداً» button (no look-alikes). */
export function generateCouponCode(random: () => number = Math.random): string {
  const alphabet = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) code += alphabet[Math.floor(random() * alphabet.length) % alphabet.length];
  return code;
}

export interface CouponEvaluation {
  ok: boolean;
  discount: number;
  errorAr: string;
}

/**
 * Discount a coupon gives on a net subtotal (after offers, before
 * tax/delivery), or the Arabic reason it cannot apply. `uses` is
 * the count from real orders (couponUses).
 */
export function evaluateCoupon(
  coupon: PosCoupon,
  netSubtotal: number,
  uses: number,
  todayKey: string
): CouponEvaluation {
  const fail = (errorAr: string): CouponEvaluation => ({ ok: false, discount: 0, errorAr });
  if (!coupon.isActive) return fail('هذا الكوبون موقوف حالياً.');
  if (coupon.startDate && todayKey < coupon.startDate) {
    return fail(`هذا الكوبون يبدأ بتاريخ ${coupon.startDate}.`);
  }
  if (coupon.endDate && todayKey > coupon.endDate) {
    return fail(`انتهى هذا الكوبون بتاريخ ${coupon.endDate}.`);
  }
  if (coupon.maxUses > 0 && uses >= coupon.maxUses) {
    return fail('استُنفد عدد مرات استخدام هذا الكوبون.');
  }
  const net = Math.max(0, round2(netSubtotal));
  if (net < coupon.minSubtotal) {
    return fail(`هذا الكوبون يحتاج مشتريات بقيمة ${coupon.minSubtotal.toFixed(2)} ر.س على الأقل؛ مجموعك الآن ${net.toFixed(2)} ر.س.`);
  }
  const discount = coupon.type === 'percent'
    ? round2((net * Math.min(100, coupon.value)) / 100)
    : round2(Math.min(net, coupon.value));
  if (discount <= 0) return fail('قيمة خصم هذا الكوبون صفر على سلتك الحالية.');
  return { ok: true, discount: Math.min(net, discount), errorAr: '' };
}

export function findCouponByHash(coupons: PosCoupon[], codeHash: string): PosCoupon | null {
  return coupons.find((c) => c.codeHash === codeHash) ?? null;
}

/** Uses of one coupon from real orders (cancelled never count). */
export function couponUses(orders: Array<Pick<Order, 'notes' | 'status'>>, couponId: string): number {
  let uses = 0;
  for (const order of orders) {
    if (order.status === 'cancelled') continue;
    if (parseLoyaltyMarker(order.notes)?.couponId === couponId) uses++;
  }
  return uses;
}

/* ---------------- Loyalty + order markers ---------------- */

export interface LoyaltyMarker {
  pointsEarned: number;
  pointsRedeemed: number;
  couponId: string;
  couponDiscount: number;
  priceEdited: boolean;
}

/**
 * Loyalty/coupon facts recorded on an order: POS sales carry them
 * in the [pos:...] extras (lp/lr/cp/cd/pe, groceryPos); website
 * orders carry a [loy:lp=..;lr=..;cp=..;cd=..] note appended at
 * checkout. Returns null when the order has neither.
 */
export function parseLoyaltyMarker(notes: string | null | undefined): LoyaltyMarker | null {
  const pos = parsePosMarker(notes);
  if (pos && (pos.pointsEarned || pos.pointsRedeemed || pos.couponId || pos.priceEdited)) {
    return {
      pointsEarned: pos.pointsEarned ?? 0,
      pointsRedeemed: pos.pointsRedeemed ?? 0,
      couponId: pos.couponId ?? '',
      couponDiscount: pos.couponDiscount ?? 0,
      priceEdited: pos.priceEdited === true,
    };
  }
  const m = /\[loy:([^\]]*)\]/.exec(notes ?? '');
  if (!m) return null;
  const marker: LoyaltyMarker = {
    pointsEarned: 0, pointsRedeemed: 0, couponId: '', couponDiscount: 0, priceEdited: false,
  };
  for (const pair of m[1].split(';')) {
    const eq = pair.indexOf('=');
    if (eq < 0) continue;
    const key = pair.slice(0, eq);
    const value = pair.slice(eq + 1);
    const num = Number(value);
    if (key === 'lp' && Number.isFinite(num) && num > 0) marker.pointsEarned = Math.floor(num);
    else if (key === 'lr' && Number.isFinite(num) && num > 0) marker.pointsRedeemed = Math.floor(num);
    else if (key === 'cp' && value) marker.couponId = value.slice(0, 64);
    else if (key === 'cd' && Number.isFinite(num) && num > 0) marker.couponDiscount = round2(num);
  }
  return marker;
}

/** Website-checkout note suffix carrying loyalty/coupon facts. */
export function loyaltyNoteSuffix(marker: Partial<LoyaltyMarker>): string {
  const parts = [
    marker.pointsEarned ? `lp=${Math.floor(marker.pointsEarned)}` : '',
    marker.pointsRedeemed ? `lr=${Math.floor(marker.pointsRedeemed)}` : '',
    marker.couponId ? `cp=${marker.couponId.replace(/[|;\]]/g, '').slice(0, 64)}` : '',
    marker.couponDiscount ? `cd=${round2(marker.couponDiscount)}` : '',
  ].filter(Boolean);
  return parts.length ? ` [loy:${parts.join(';')}]` : '';
}

/** Stable customer key from a phone: last 9 digits (Saudi mobile). */
export function phoneKey(phone: string | null | undefined): string {
  const digits = (phone ?? '')
    .replace(/[٠-٩]/g, (ch) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch)))
    .replace(/[^0-9]/g, '');
  return digits.length >= 9 ? digits.slice(-9) : digits;
}

export interface LoyaltyBalance {
  earned: number;
  redeemed: number;
  balance: number;
  /** Earned on invoices not completed yet (credit/website in flight). */
  pendingEarn: number;
}

/**
 * A customer's points from their real orders (matched by phone).
 * Earn counts on completed invoices only; redeem counts from the
 * sale unless cancelled, so points cannot be spent twice while an
 * invoice is still open.
 */
export function loyaltyBalance(
  orders: Array<Pick<Order, 'notes' | 'status' | 'customerPhone'>>,
  phone: string
): LoyaltyBalance {
  const key = phoneKey(phone);
  let earned = 0;
  let redeemed = 0;
  let pendingEarn = 0;
  if (key.length >= 9) {
    for (const order of orders) {
      if (order.status === 'cancelled' || phoneKey(order.customerPhone) !== key) continue;
      const marker = parseLoyaltyMarker(order.notes);
      if (!marker) continue;
      redeemed += marker.pointsRedeemed;
      if (order.status === 'completed') earned += marker.pointsEarned;
      else pendingEarn += marker.pointsEarned;
    }
  }
  return { earned, redeemed, balance: Math.max(0, earned - redeemed), pendingEarn };
}

/** Points a paid amount earns under the manager's rate. */
export function pointsForAmount(paidSar: number, settings: PosSettings): number {
  if (!settings.loyaltyEnabled || paidSar <= 0) return 0;
  return Math.floor(paidSar * settings.loyaltyEarnPerSar);
}

export interface RedeemEvaluation {
  ok: boolean;
  points: number;
  discount: number;
  errorAr: string;
}

/**
 * Redeem `requestedPoints` (0 = as many as useful) against a net
 * subtotal: never more than the balance, never more discount than
 * the net, and not below the manager's minimum.
 */
export function evaluateRedeem(params: {
  balance: number;
  requestedPoints: number;
  netSubtotal: number;
  settings: PosSettings;
}): RedeemEvaluation {
  const { settings } = params;
  const fail = (errorAr: string): RedeemEvaluation =>
    ({ ok: false, points: 0, discount: 0, errorAr });
  if (!settings.loyaltyEnabled) return fail('نقاط الولاء غير مفعّلة في إعدادات الكاشير.');
  if (settings.loyaltyRedeemSarPerPoint <= 0) return fail('قيمة النقطة غير مضبوطة في إعدادات الكاشير.');
  const balance = Math.max(0, Math.floor(params.balance));
  if (balance <= 0) return fail('لا نقاط متاحة لهذا العميل بعد.');
  const net = Math.max(0, round2(params.netSubtotal));
  const maxUseful = Math.floor(net / settings.loyaltyRedeemSarPerPoint);
  let points = params.requestedPoints > 0
    ? Math.min(Math.floor(params.requestedPoints), balance)
    : Math.min(balance, maxUseful);
  points = Math.min(points, maxUseful);
  if (points < settings.loyaltyMinRedeemPoints) {
    return fail(
      `الاستبدال يبدأ من ${settings.loyaltyMinRedeemPoints} نقطة؛ المتاح القابل للاستبدال الآن ${points} نقطة.`
    );
  }
  if (points <= 0) return fail('لا نقاط قابلة للاستبدال على هذه السلة.');
  return {
    ok: true,
    points,
    discount: Math.min(net, round2(points * settings.loyaltyRedeemSarPerPoint)),
    errorAr: '',
  };
}

/* ---------------- Credit accounts per customer ---------------- */

export interface CreditAccount {
  phoneKey: string;
  customerName: string;
  customerPhone: string;
  pending: Order[];
  pendingTotal: number;
  overdueCount: number;
  oldestDueDate: string;
}

/** Unpaid credit invoices grouped into one account per customer. */
export function creditAccounts(orders: Order[], orgId: string, todayKey: string): CreditAccount[] {
  const byPhone = new Map<string, CreditAccount>();
  for (const order of orders) {
    if (order.orgId !== orgId) continue;
    const marker = parsePosMarker(order.notes);
    if (marker?.kind !== 'sale' || marker.payment !== 'credit' ||
        order.status === 'completed' || order.status === 'cancelled') continue;
    const key = phoneKey(order.customerPhone) || order.customerPhone;
    const account = byPhone.get(key) ?? {
      phoneKey: key,
      customerName: order.customerName,
      customerPhone: order.customerPhone,
      pending: [],
      pendingTotal: 0,
      overdueCount: 0,
      oldestDueDate: '',
    };
    account.pending.push(order);
    account.pendingTotal = round2(account.pendingTotal + order.grandTotal);
    if (marker.dueDate) {
      if (marker.dueDate < todayKey) account.overdueCount++;
      if (!account.oldestDueDate || marker.dueDate < account.oldestDueDate) {
        account.oldestDueDate = marker.dueDate;
      }
    }
    byPhone.set(key, account);
  }
  return [...byPhone.values()]
    .map((a) => ({ ...a, pending: a.pending.sort((x, y) => x.createdAt.localeCompare(y.createdAt)) }))
    .sort((a, b) => b.pendingTotal - a.pendingTotal);
}

/* ---------------- Shift expenses + Z closing ---------------- */

export interface ShiftExpense {
  id: string;
  at: string;
  amount: number;
  reason: string;
  byName: string;
}

export function parseShiftExpenses(raw: unknown): ShiftExpense[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((e): e is ShiftExpense => Boolean(e) && typeof e === 'object' &&
      typeof (e as ShiftExpense).id === 'string' &&
      typeof (e as ShiftExpense).amount === 'number' && (e as ShiftExpense).amount > 0)
    .slice(0, 200)
    .map((e) => ({
      id: e.id.slice(0, 64),
      at: str(e.at, 64),
      amount: round2(e.amount),
      reason: str(e.reason, 200),
      byName: str(e.byName, 120),
    }));
}

export function expensesTotal(expenses: ShiftExpense[]): number {
  return round2(expenses.reduce((sum, e) => sum + e.amount, 0));
}

export interface ZClosing {
  openingCash: number;
  cashSales: number;
  cardSales: number;
  cashReturns: number;
  cardReturns: number;
  expenses: number;
  expectedCash: number;
  expectedCard: number;
  countedCash: number;
  countedCard: number;
  /** counted - expected; negative = عجز, positive = زيادة. */
  cashVariance: number;
  cardVariance: number;
}

/**
 * Z closing truth: expected drawer cash = opening float + cash
 * sales - cash refunds - drawer expenses; expected card = card
 * sales - card refunds. Variance is counted minus expected.
 */
export function zClosing(params: {
  openingCash: number;
  cashSales: number;
  cardSales: number;
  cashReturns: number;
  cardReturns: number;
  expenses: number;
  countedCash: number;
  countedCard: number;
}): ZClosing {
  const expectedCash = round2(
    params.openingCash + params.cashSales - params.cashReturns - params.expenses
  );
  const expectedCard = round2(params.cardSales - params.cardReturns);
  return {
    openingCash: round2(params.openingCash),
    cashSales: round2(params.cashSales),
    cardSales: round2(params.cardSales),
    cashReturns: round2(params.cashReturns),
    cardReturns: round2(params.cardReturns),
    expenses: round2(params.expenses),
    expectedCash,
    expectedCard,
    countedCash: round2(Math.max(0, params.countedCash)),
    countedCard: round2(Math.max(0, params.countedCard)),
    cashVariance: round2(Math.max(0, params.countedCash) - expectedCash),
    cardVariance: round2(Math.max(0, params.countedCard) - expectedCard),
  };
}

/** «مطابق» / «عجز ٥٫٠٠» / «زيادة ٥٫٠٠» for one variance amount. */
export function varianceLabelAr(variance: number, money: (n: number) => string): string {
  if (Math.abs(variance) < 0.005) return 'مطابق تماماً';
  return variance < 0 ? `عجز ${money(Math.abs(variance))}` : `زيادة ${money(variance)}`;
}

/* ---------------- Manager PIN + discount limit ---------------- */

export const PIN_MIN_LENGTH = 6;
export const PIN_MAX_LENGTH = 12;

export function pinFormatError(pin: string): string {
  if (!/^\d+$/.test(pin)) return 'رمز المدير أرقام فقط.';
  if (pin.length < PIN_MIN_LENGTH) return `رمز المدير ${PIN_MIN_LENGTH} أرقام على الأقل حتى لا يُخمَّن بسهولة.`;
  if (pin.length > PIN_MAX_LENGTH) return `رمز المدير ${PIN_MAX_LENGTH} رقماً كحد أقصى.`;
  if (/^(\d)\1+$/.test(pin) || pin === '123456' || pin === '654321') {
    return 'هذا الرمز سهل التخمين؛ اختر أرقاماً أخرى.';
  }
  return '';
}

const toHex = (bytes: Uint8Array): string =>
  [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
const fromHex = (hex: string): Uint8Array =>
  new Uint8Array((hex.match(/.{2}/g) ?? []).map((h) => parseInt(h, 16)));

/**
 * PBKDF2-SHA256 PIN hash with a random salt, stored as
 * `pbkdf2$iterations$saltHex$hashHex`. Verification recomputes and
 * compares in constant time over the hash bytes.
 */
export async function hashManagerPin(pin: string, iterations = 120_000): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations },
    key, 256
  );
  return `pbkdf2$${iterations}$${toHex(salt)}$${toHex(new Uint8Array(bits))}`;
}

export async function verifyManagerPin(pin: string, stored: string): Promise<boolean> {
  const parts = (stored ?? '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = Number(parts[1]);
  if (!Number.isFinite(iterations) || iterations < 1000 || iterations > 2_000_000) return false;
  try {
    const key = await crypto.subtle.importKey(
      'raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']
    );
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', hash: 'SHA-256', salt: fromHex(parts[2]) as BufferSource, iterations },
      key, 256
    );
    const actual = new Uint8Array(bits);
    const expected = fromHex(parts[3]);
    if (actual.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
    return diff === 0;
  } catch {
    return false;
  }
}

/**
 * Does this manual discount need the manager PIN? The manager
 * never needs it; an employee discount above the manager-set
 * percent of the net does. Coupon/loyalty discounts are
 * manager-created terms and do not count toward the limit.
 */
export function discountNeedsPin(params: {
  role: UserRole | undefined;
  manualDiscount: number;
  netBeforeDiscount: number;
  limitPercent: number;
}): boolean {
  if (params.role === 'organization_manager' || params.role === 'platform_admin') return false;
  const net = Math.max(0, params.netBeforeDiscount);
  if (net <= 0 || params.manualDiscount <= 0) return false;
  const allowed = round2((net * clamp(params.limitPercent, 0, 100, 0)) / 100);
  return round2(params.manualDiscount) > allowed + 0.005;
}

/* ---------------- Cashier-only permission ---------------- */

export const CASHIER_ONLY_PERMISSIONS: StaffPermissionKey[] = [
  'pos.cashier', 'orders.view', 'orders.update_status',
];

/**
 * Cashier-only employee (محمد 2026-12-29): sees the POS (with its
 * shift) and invoices/orders only — no products, reports, store
 * setup or customers section. The preset also carries
 * orders.view + orders.update_status because the published rules
 * require them to ring and walk a POS sale.
 */
export function isCashierOnly(
  role: UserRole | undefined,
  permissions: StaffPermissionKey[]
): boolean {
  return role === 'employee' && permissions.includes('pos.cashier');
}

export const CASHIER_ONLY_SECTIONS = ['pos', 'orders', 'help_center'];

/* ---------------- Phase-3 reports ---------------- */

export interface CashierSalesRow {
  cashier: string;
  invoices: number;
  sales: number;
  cash: number;
  card: number;
  creditPending: number;
  returns: number;
  discounts: number;
}

export interface ProductSalesRow {
  productId: string;
  name: string;
  qty: number;
  revenue: number;
}

export interface PosPhase3Report {
  /** Signed sales (returns negative, unpaid credit excluded). */
  salesTotal: number;
  /** Tax inside POS invoices (marker taxAmount; website orders carry none). */
  taxTotal: number;
  /** Cost of goods sold from recorded product costs (current cost). */
  costTotal: number;
  /** salesTotal - taxTotal - costTotal, over cost-covered lines only. */
  netProfit: number;
  /** Revenue of lines whose product has a recorded cost. */
  costCoveredRevenue: number;
  /** Revenue of lines with NO recorded cost (profit unknown there). */
  costMissingRevenue: number;
  costCoveragePercent: number;
  leastSelling: ProductSalesRow[];
  perCashier: CashierSalesRow[];
}

/**
 * Profit/tax/least-selling/per-cashier from real orders in the
 * caller's already-filtered period. Cost uses each product's
 * recorded cost price (phase 2 marker); lines without a cost are
 * reported separately instead of pretending their profit is the
 * full price. Returns subtract their revenue and cost back.
 */
export function computePosPhase3Report(
  orders: Order[],
  products: Product[],
  orgId: string
): PosPhase3Report {
  const costByProduct = new Map<string, number | null>();
  for (const p of products) {
    if (p.orgId === orgId) costByProduct.set(p.id, productCost(p.description));
  }
  let salesTotal = 0;
  let taxTotal = 0;
  let costTotal = 0;
  let costCoveredRevenue = 0;
  let costMissingRevenue = 0;
  const productRows = new Map<string, ProductSalesRow>();
  for (const p of products) {
    if (p.orgId === orgId) {
      productRows.set(p.id, { productId: p.id, name: p.name, qty: 0, revenue: 0 });
    }
  }
  const cashiers = new Map<string, CashierSalesRow>();

  for (const order of orders) {
    if (order.orgId !== orgId || order.status === 'cancelled' ||
        order.paymentStatus === 'failed') continue;
    const marker = parsePosMarker(order.notes);
    const isReturn = marker?.kind === 'return';
    const creditPending = marker?.payment === 'credit' && order.status !== 'completed';
    const sign = isReturn ? -1 : 1;
    if (!creditPending) {
      salesTotal = round2(salesTotal + sign * order.grandTotal);
      taxTotal = round2(taxTotal + sign * (marker?.taxAmount ?? 0));
      for (const item of order.items) {
        const row = productRows.get(item.productId) ?? {
          productId: item.productId, name: item.productName, qty: 0, revenue: 0,
        };
        row.qty += sign * item.quantity;
        row.revenue = round2(row.revenue + sign * item.lineTotal);
        productRows.set(item.productId, row);
        const cost = costByProduct.get(item.productId);
        if (cost === null || cost === undefined) {
          costMissingRevenue = round2(costMissingRevenue + sign * item.lineTotal);
        } else {
          costTotal = round2(costTotal + sign * cost * item.quantity);
          costCoveredRevenue = round2(costCoveredRevenue + sign * item.lineTotal);
        }
      }
    }
    if (marker?.cashier) {
      const row = cashiers.get(marker.cashier) ?? {
        cashier: marker.cashier, invoices: 0, sales: 0, cash: 0, card: 0,
        creditPending: 0, returns: 0, discounts: 0,
      };
      if (isReturn) {
        row.returns = round2(row.returns + order.grandTotal);
      } else if (creditPending) {
        row.creditPending = round2(row.creditPending + order.grandTotal);
      } else {
        row.invoices++;
        row.sales = round2(row.sales + order.grandTotal);
        row.discounts = round2(row.discounts + order.discountTotal);
        if (marker.payment === 'mixed') {
          row.cash = round2(row.cash + (marker.cashAmount ?? 0));
          row.card = round2(row.card + (marker.cardAmount ?? 0));
        } else if (marker.payment === 'card') {
          row.card = round2(row.card + order.grandTotal);
        } else if (marker.payment === 'cash') {
          row.cash = round2(row.cash + order.grandTotal);
        }
        // Settled credit: the sale counts; its cash/card split was
        // recorded at settlement, not on the marker — left out of
        // the split rather than guessed.
      }
      cashiers.set(marker.cashier, row);
    }
  }

  const coveredBase = round2(costCoveredRevenue + costMissingRevenue);
  return {
    salesTotal,
    taxTotal,
    costTotal,
    netProfit: round2(costCoveredRevenue - taxTotal - costTotal),
    costCoveredRevenue,
    costMissingRevenue,
    costCoveragePercent: coveredBase > 0
      ? Math.round((costCoveredRevenue / coveredBase) * 1000) / 10
      : 0,
    leastSelling: [...productRows.values()]
      .sort((a, b) => a.qty - b.qty || a.revenue - b.revenue || a.name.localeCompare(b.name, 'ar'))
      .slice(0, 10),
    perCashier: [...cashiers.values()].sort((a, b) => b.sales - a.sales),
  };
}
