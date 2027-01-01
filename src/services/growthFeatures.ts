/**
 * Growth features (محمد 2027-01-01, from reference videos):
 * waiter call from table QR, Google review request after a
 * completed order, abandoned-cart recovery inside the store,
 * win-back / slow-hour WhatsApp segments for the manager,
 * loyalty+coupon abuse audit, privacy/terms text, local error
 * log + org backup export, interactive premium hero picks.
 * Pure logic here; UI wires it. No new Firestore collection:
 * waiter calls ride the published appointments shape (like table
 * booking), settings ride posJson, cart/errors stay on device.
 */
import type { Order } from '../types/metjar';
import { parseLoyaltyMarker, phoneKey, type PosSettings } from './posPhase3';
import { safeLocalStorage } from './safeStorage';

/* ---------------- Waiter call (table QR) ---------------- */

export const WAITER_CALL_LABEL = 'استدعاء نادل';

/** Table number from ?table= (digits/Arabic-Indic, 1-999). */
export function tableFromSearch(search: string): string {
  const raw = new URLSearchParams(search).get('table') ?? '';
  const digits = raw.replace(/[٠-٩]/g, (ch) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(ch))).replace(/[^0-9]/g, '');
  const n = Number(digits);
  return n >= 1 && n <= 999 ? String(n) : '';
}

export function waiterCallError(table: string, phone: string): string {
  if (!tableFromSearch(`?table=${encodeURIComponent(table)}`)) return 'اكتب رقم الطاولة.';
  if (phone.trim() && phoneKey(phone).length < 9) return 'رقم الجوال غير صحيح، أو اتركه فارغاً.';
  return '';
}

/** Appointment-shaped payload so the call lands in «مواعيد وحجز». */
export function waiterCallPayload(params: {
  orgId: string; branchId: string; branchName: string;
  table: string; phone: string; note: string; now: Date;
}) {
  const table = tableFromSearch(`?table=${encodeURIComponent(params.table)}`);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    orgId: params.orgId,
    branchId: params.branchId,
    branchName: params.branchName,
    name: `طاولة ${table}`,
    email: '',
    // Rules require a phone; the table is the address, so an
    // empty phone is recorded as the branch-line placeholder and
    // the note says the customer is at the table.
    phone: phoneKey(params.phone).length >= 9 ? params.phone.trim() : '0500000000',
    doctor: `${WAITER_CALL_LABEL} — طاولة ${table}`,
    date: `${params.now.getFullYear()}-${pad(params.now.getMonth() + 1)}-${pad(params.now.getDate())}`,
    time: `${pad(params.now.getHours())}:${pad(params.now.getMinutes())}`,
    message: `العميل على طاولة ${table} ويطلب النادل.${params.note.trim() ? ` ${params.note.trim().slice(0, 300)}` : ''}`,
  };
}

export function isWaiterCall(doctor: string): boolean {
  return (doctor ?? '').startsWith(WAITER_CALL_LABEL);
}

/* ---------------- Google review request ---------------- */

/** Only real Google review destinations; never a look-alike host. */
export function validGoogleReviewUrl(raw: string): string {
  try {
    const url = new URL((raw ?? '').trim());
    if (url.protocol !== 'https:') return '';
    const host = url.hostname.toLowerCase();
    const ok = host === 'g.page' || host === 'maps.app.goo.gl' ||
      host === 'www.google.com' || host === 'google.com' ||
      host.endsWith('.google.com') || host.endsWith('.google.sa');
    return ok ? url.toString().slice(0, 500) : '';
  } catch {
    return '';
  }
}

/**
 * Show the review ask only after a completed order, once per
 * order on this device. Points are for the visit/order itself
 * (already earned), never for a positive rating — the copy says
 * so, so no review is bought or faked.
 */
export function reviewPromptOrder(
  orders: Array<Pick<Order, 'id' | 'status' | 'createdAt'>>,
  dismissed: ReadonlySet<string>
): string {
  const done = orders
    .filter((o) => o.status === 'completed' && !dismissed.has(o.id))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return done[0]?.id ?? '';
}

export const REVIEW_DISMISSED_KEY = 'metjar_review_dismissed_v1';
export function loadDismissedReviews(): Set<string> {
  try {
    const raw = JSON.parse(safeLocalStorage.get(REVIEW_DISMISSED_KEY) ?? '[]') as unknown;
    return new Set(Array.isArray(raw) ? raw.filter((x): x is string => typeof x === 'string').slice(-100) : []);
  } catch { return new Set(); }
}
export function dismissReview(orderId: string): void {
  const set = loadDismissedReviews();
  set.add(orderId);
  safeLocalStorage.set(REVIEW_DISMISSED_KEY, JSON.stringify([...set].slice(-100)));
}

/* ---------------- Abandoned cart (inside the store) ---------------- */

export interface SavedCart { itemsJson: string; count: number; total: number; savedAt: number }
export const cartKey = (storeSlug: string) => `metjar_cart_v1_${storeSlug}`;

export function saveAbandonedCart(storeSlug: string, items: unknown[], total: number, now = Date.now()): void {
  if (!items.length) { safeLocalStorage.remove(cartKey(storeSlug)); return; }
  safeLocalStorage.set(cartKey(storeSlug), JSON.stringify({
    itemsJson: JSON.stringify(items).slice(0, 20000), count: items.length,
    total: Math.round(total * 100) / 100, savedAt: now,
  } satisfies SavedCart));
}

export function loadAbandonedCart(storeSlug: string, now = Date.now()): SavedCart | null {
  try {
    const raw = JSON.parse(safeLocalStorage.get(cartKey(storeSlug)) ?? 'null') as SavedCart | null;
    if (!raw || !raw.count || now - raw.savedAt > 7 * 24 * 3600_000) return null;
    return raw;
  } catch { return null; }
}
export function clearAbandonedCart(storeSlug: string): void {
  safeLocalStorage.remove(cartKey(storeSlug));
}

/* ---------------- Win-back / slow hours (manager, WhatsApp) ---------------- */

export interface WinbackCustomer {
  phone: string; name: string; lastOrderAt: string; daysAway: number; orders: number; spent: number;
}

/** Customers whose last completed order was >= minDays ago. */
export function inactiveCustomers(orders: Order[], orgId: string, now: Date, minDays = 14): WinbackCustomer[] {
  const byPhone = new Map<string, WinbackCustomer>();
  for (const o of orders) {
    if (o.orgId !== orgId || o.status !== 'completed') continue;
    const key = phoneKey(o.customerPhone);
    if (key.length < 9 || key === '500000000') continue;
    const cur = byPhone.get(key);
    if (!cur) {
      byPhone.set(key, { phone: o.customerPhone, name: o.customerName, lastOrderAt: o.createdAt, daysAway: 0, orders: 1, spent: o.grandTotal });
    } else {
      cur.orders++; cur.spent += o.grandTotal;
      if (o.createdAt > cur.lastOrderAt) { cur.lastOrderAt = o.createdAt; cur.name = o.customerName; cur.phone = o.customerPhone; }
    }
  }
  return [...byPhone.values()]
    .map((c) => ({ ...c, daysAway: Math.floor((now.getTime() - Date.parse(c.lastOrderAt)) / 86400_000) }))
    .filter((c) => c.daysAway >= minDays)
    .sort((a, b) => b.spent - a.spent);
}

/** Quietest trading hour (fewest completed orders, 8:00-23:00). */
export function slowestHour(orders: Order[], orgId: string): { hour: number; orders: number } | null {
  const counts = new Array(24).fill(0) as number[];
  let any = false;
  for (const o of orders) {
    if (o.orgId !== orgId || o.status !== 'completed') continue;
    const h = new Date(o.createdAt).getHours();
    if (Number.isFinite(h)) { counts[h]++; any = true; }
  }
  if (!any) return null;
  let best = 8;
  for (let h = 8; h <= 23; h++) if (counts[h] < counts[best]) best = h;
  return { hour: best, orders: counts[best] };
}

export function winbackWhatsappUrl(c: WinbackCustomer, storeName: string, offer: string): string {
  const digits = c.phone.replace(/[^0-9]/g, '');
  const intl = digits.startsWith('966') ? digits : `966${digits.replace(/^0/, '')}`;
  const text = [
    `السلام عليكم ${c.name || ''}، اشتقنا لك في ${storeName} 🌿`,
    offer.trim() ? `عندنا لك: ${offer.trim()}` : 'طلبك المفضل جاهز متى ما حبيت.',
    'اطلب من موقعنا أو رد على هذه الرسالة.',
    'لإيقاف الرسائل رد بكلمة: إيقاف',
  ].join('\n');
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}

/* ---------------- Loyalty / coupon abuse audit ---------------- */

export interface AbuseFinding { kind: string; detailAr: string; orderId: string }

/**
 * Detect reuse/forgery patterns from real orders: coupon used
 * past its cap, same phone reusing one coupon many times,
 * points redeemed beyond earned, coupon discount larger than
 * the coupon terms allow on that order total.
 */
export function loyaltyCouponAudit(orders: Order[], orgId: string, settings: PosSettings): AbuseFinding[] {
  const findings: AbuseFinding[] = [];
  const orgOrders = orders.filter((o) => o.orgId === orgId && o.status !== 'cancelled');
  const couponById = new Map(settings.coupons.map((c) => [c.id, c]));
  const usesByCoupon = new Map<string, number>();
  const usesByPhoneCoupon = new Map<string, number>();
  const earnedByPhone = new Map<string, number>();
  const redeemedByPhone = new Map<string, number>();
  for (const o of orgOrders) {
    const m = parseLoyaltyMarker(o.notes);
    if (!m) continue;
    const key = phoneKey(o.customerPhone);
    if (o.status === 'completed') earnedByPhone.set(key, (earnedByPhone.get(key) ?? 0) + m.pointsEarned);
    redeemedByPhone.set(key, (redeemedByPhone.get(key) ?? 0) + m.pointsRedeemed);
    if (m.couponId) {
      usesByCoupon.set(m.couponId, (usesByCoupon.get(m.couponId) ?? 0) + 1);
      const pk = `${key}|${m.couponId}`;
      usesByPhoneCoupon.set(pk, (usesByPhoneCoupon.get(pk) ?? 0) + 1);
      const coupon = couponById.get(m.couponId);
      if (coupon) {
        const cap = coupon.type === 'percent'
          ? (o.grandTotal + m.couponDiscount) * coupon.value / 100 + 0.01
          : coupon.value + 0.01;
        if (m.couponDiscount > cap) {
          findings.push({ kind: 'coupon_discount_over_terms', orderId: o.id,
            detailAr: `خصم كوبون «${coupon.label}» في طلب ${o.orderNumber} أكبر مما تسمح به شروطه.` });
        }
      } else {
        findings.push({ kind: 'unknown_coupon', orderId: o.id,
          detailAr: `طلب ${o.orderNumber} يحمل كوبوناً غير موجود في إعداداتك الحالية.` });
      }
    }
  }
  for (const [id, uses] of usesByCoupon) {
    const coupon = couponById.get(id);
    if (coupon && coupon.maxUses > 0 && uses > coupon.maxUses) {
      findings.push({ kind: 'coupon_over_cap', orderId: '',
        detailAr: `كوبون «${coupon.label}» استُخدم ${uses} مرة وحدّه ${coupon.maxUses}.` });
    }
  }
  for (const [pk, uses] of usesByPhoneCoupon) {
    if (uses >= 3) {
      findings.push({ kind: 'coupon_repeat_phone', orderId: '',
        detailAr: `رقم جوال واحد استخدم الكوبون نفسه ${uses} مرات؛ راجعه إن كان الكوبون لمرة واحدة.` });
    }
  }
  for (const [key, redeemed] of redeemedByPhone) {
    const earned = earnedByPhone.get(key) ?? 0;
    if (redeemed > earned) {
      findings.push({ kind: 'points_over_redeemed', orderId: '',
        detailAr: `عميل استبدل ${redeemed} نقطة بينما كسب ${earned} فقط؛ راجع طلباته.` });
    }
  }
  return findings;
}

/** The 14-item vulnerability checklist, honestly scored for us. */
export const SECURITY_CHECKLIST: Array<{ itemAr: string; status: 'protected' | 'partial' | 'open'; noteAr: string }> = [
  { itemAr: 'دخول /admin بلا صلاحية', status: 'protected', noteAr: 'الدور من سجل المستخدم وقواعد Firestore، لا من الرابط.' },
  { itemAr: 'تغيير معرّفات طلبات/مؤسسات أخرى', status: 'protected', noteAr: 'عزل مؤسسات وفروع في القواعد.' },
  { itemAr: 'كشف مفاتيح API و.env', status: 'protected', noteAr: 'مفتاح Firebase العام ليس سراً؛ المفاتيح السرية لا تُحفظ في المتصفح ومفتاح ميسر السري يُرفض.' },
  { itemAr: 'تعديل سعر من المتصفح (data-price)', status: 'partial', noteAr: 'الدفع الإلكتروني يعيد التسعير خادمياً عند تفعيله؛ طلب الدفع عند الاستلام ما زال يحتاج تأكيد المؤسسة قبل التجهيز حتى خادم إعادة التسعير.' },
  { itemAr: 'تزوير حالة «مدفوع»', status: 'protected', noteAr: 'حالة الدفع لا تُصدَّق إلا من الخادم؛ علامات العميل تُتجاهل.' },
  { itemAr: 'إعادة استخدام كوبون', status: 'partial', noteAr: 'الاستخدام يُعدّ من الطلبات الحقيقية وحدّ الاستخدام يُفحص، والتدقيق الجديد ينبّه للتكرار؛ المنع الخادمي الكامل يحتاج خادماً.' },
  { itemAr: 'تسجيل بـ role=admin', status: 'protected', noteAr: 'لا ترقية ذاتية؛ الأدوار من دعوات وقائمة مديري منصة موثوقة.' },
  { itemAr: 'تخمين كلمات المرور', status: 'partial', noteAr: 'حد المحاولات بيد Firebase Auth؛ رمز المدير 6 أرقام فأكثر بقفل محاولات في الكاشير.' },
  { itemAr: 'XSS في النصوص والروابط', status: 'protected', noteAr: 'تعقيم روابط وصور، ورفض SVG، وهروب طباعة/CSV/Excel.' },
  { itemAr: 'SQL Injection', status: 'protected', noteAr: 'لا قاعدة SQL؛ Firestore باستعلامات مقيدة.' },
  { itemAr: 'Prompt Injection في الذكاء', status: 'partial', noteAr: 'لا ذكاء يغيّر بيانات المنصة من نص عميل؛ أي ميزة ذكاء قادمة تُبنى بحدود صريحة.' },
  { itemAr: 'سبام طلبات عامة يستنزف الحصة', status: 'open', noteAr: 'يحتاج App Check لاحقاً؛ الزائر يجلب متجره فقط لتقليل القراءة.' },
  { itemAr: 'استبدال نقاط أكثر من الرصيد', status: 'partial', noteAr: 'الرصيد مشتق من الطلبات والاستبدال يُخصم فوراً؛ التدقيق ينبّه لأي تجاوز.' },
  { itemAr: 'روابط/صور خبيثة من المؤسسة', status: 'protected', noteAr: 'HTTPS فقط لروابط الإعلانات والتقييم، وصور بأنواع آمنة وحد حجم.' },
];

/* ---------------- Privacy / terms / errors / backup ---------------- */

export const PRIVACY_AR = [
  'نحفظ بيانات الطلب (الاسم والجوال والعنوان والطلبات) لتشغيل متجر المؤسسة التي طلبت منها فقط، ولا نبيعها.',
  'نقاط الولاء والكوبونات مرتبطة برقم جوالك داخل المؤسسة نفسها.',
  'رسائل واتساب التسويقية من المؤسسة يدوية، ويمكنك إيقافها بالرد بكلمة «إيقاف».',
  'لا نحفظ بيانات بطاقتك؛ الدفع الإلكتروني عند تفعيله يذهب لبوابة الدفع مباشرة.',
  'لطلب حذف بياناتك تواصل مع المؤسسة أو صاحب المنصة واتساب.',
];
export const TERMS_AR = [
  'الطلب يصل المؤسسة وتؤكده قبل التجهيز؛ الدفع عند الاستلام ما لم تُفعّل المؤسسة الدفع الإلكتروني.',
  'الأسعار والعروض من المؤسسة نفسها وقد تتغير؛ السعر المؤكد هو ما تؤكده المؤسسة في طلبك.',
  'نقاط الولاء والكوبونات بشروط المؤسسة المعلنة، ولا تُستبدل نقداً.',
  'التقييم على Google اختياري تماماً، والنقاط مقابل زيارتك وطلبك لا مقابل تقييم إيجابي.',
];

export interface LocalError { at: string; message: string }
export const ERROR_LOG_KEY = 'metjar_error_log_v1';
export function recordLocalError(message: string, now = new Date()): void {
  const log = loadLocalErrors();
  log.unshift({ at: now.toISOString(), message: String(message).slice(0, 300) });
  safeLocalStorage.set(ERROR_LOG_KEY, JSON.stringify(log.slice(0, 50)));
}
export function loadLocalErrors(): LocalError[] {
  try {
    const raw = JSON.parse(safeLocalStorage.get(ERROR_LOG_KEY) ?? '[]') as unknown;
    return Array.isArray(raw) ? raw.filter((e): e is LocalError =>
      Boolean(e) && typeof (e as LocalError).message === 'string').slice(0, 50) : [];
  } catch { return []; }
}

/** Downloadable JSON backup of the org's own visible data. */
export function orgBackupJson(params: {
  orgName: string; exportedAt: string;
  products: unknown[]; categories: unknown[]; branches: unknown[];
  orders: unknown[]; customers: unknown[];
}): string {
  return JSON.stringify({
    app: 'موقعي الإلكتروني', kind: 'org-backup-v1',
    orgName: params.orgName, exportedAt: params.exportedAt,
    counts: {
      products: params.products.length, categories: params.categories.length,
      branches: params.branches.length, orders: params.orders.length,
      customers: params.customers.length,
    },
    products: params.products, categories: params.categories,
    branches: params.branches, orders: params.orders, customers: params.customers,
  }, null, 2);
}

/* ---------------- Interactive premium hero ---------------- */

export interface HeroPick { id: string; name: string; imageUrl: string; price: number }

/** Featured products with images become tappable hero scenes. */
export function heroPicks(
  products: Array<{ id: string; name: string; imageUrl?: string; price: number; isFeatured?: boolean; isAvailable?: boolean; isVisibleInStore?: boolean }>,
  max = 5
): HeroPick[] {
  return products
    .filter((p) => p.isFeatured && p.imageUrl && p.isAvailable !== false && p.isVisibleInStore !== false)
    .slice(0, max)
    .map((p) => ({ id: p.id, name: p.name, imageUrl: p.imageUrl!, price: p.price }));
}
