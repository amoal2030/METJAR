/**
 * Purchase-UX lessons (2027-01-01 videos): sticky primary action,
 * one primary action, full total from the start, forgiving search
 * (smartSearchMatch in groceryPos), instant field validation,
 * recently viewed, 60-30-10 color balance, live animated numbers.
 * Pure helpers so they are unit-tested without a browser.
 */

export interface FieldCheck { ok: boolean; messageAr: string; messageEn: string }

/** Instant validation as the customer types — Saudi mobile. */
export function checkSaudiPhone(raw: string): FieldCheck {
  const digits = (raw ?? '').replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[^0-9+]/g, '');
  if (!digits) return { ok: false, messageAr: 'اكتب رقم جوالك', messageEn: 'Enter your mobile number' };
  const local = digits.replace(/^\+?966/, '0');
  if (/^05\d{8}$/.test(local)) return { ok: true, messageAr: 'رقم صحيح ✓', messageEn: 'Valid number ✓' };
  return { ok: false, messageAr: 'الرقم يبدأ بـ05 ويتكون من 10 أرقام', messageEn: 'Number starts with 05, 10 digits' };
}

export function checkCustomerName(raw: string): FieldCheck {
  const name = (raw ?? '').trim();
  if (name.length >= 2) return { ok: true, messageAr: 'تمام ✓', messageEn: 'OK ✓' };
  return { ok: false, messageAr: 'اكتب اسمك', messageEn: 'Enter your name' };
}

export function checkEmailInstant(raw: string): FieldCheck {
  const email = (raw ?? '').trim();
  if (!email) return { ok: false, messageAr: 'اكتب بريدك الإلكتروني', messageEn: 'Enter your email' };
  if (/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return { ok: true, messageAr: 'بريد صحيح ✓', messageEn: 'Valid email ✓' };
  return { ok: false, messageAr: 'صيغة البريد غير صحيحة، مثال name@mail.com', messageEn: 'Invalid email format' };
}

/** Full total from the start: every component named, no surprise fees. */
export interface TotalBreakdown { subtotal: number; discount: number; delivery: number; total: number; linesAr: string[] }
export function totalBreakdown(subtotal: number, discount: number, delivery: number): TotalBreakdown {
  const s = Math.max(0, subtotal), d = Math.min(Math.max(0, discount), s), f = Math.max(0, delivery);
  const total = Math.round((s - d + f) * 100) / 100;
  const linesAr = [`المجموع الفرعي ${s.toFixed(2)}`];
  if (d > 0) linesAr.push(`الخصم −${d.toFixed(2)}`);
  linesAr.push(f > 0 ? `رسوم التوصيل ${f.toFixed(2)}` : 'الاستلام بدون رسوم');
  linesAr.push(`الإجمالي الكامل ${total.toFixed(2)} — لا رسوم إضافية عند الإتمام`);
  return { subtotal: s, discount: d, delivery: f, total, linesAr };
}

/* Recently viewed, per store, on the customer's device only. */
const RV_PREFIX = 'metjar-recently-viewed:';
export function recordRecentlyViewed(storeSlug: string, productId: string, storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage()): string[] {
  const list = readRecentlyViewed(storeSlug, storage).filter((id) => id !== productId);
  list.unshift(productId);
  const capped = list.slice(0, 12);
  try { storage?.setItem(RV_PREFIX + storeSlug, JSON.stringify(capped)); } catch { /* private mode */ }
  return capped;
}
export function readRecentlyViewed(storeSlug: string, storage: Pick<Storage, 'getItem' | 'setItem'> | null = safeStorage()): string[] {
  try {
    const parsed = JSON.parse(storage?.getItem(RV_PREFIX + storeSlug) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
  } catch { return []; }
}
function safeStorage(): Storage | null {
  try { return typeof localStorage !== 'undefined' ? localStorage : null; } catch { return null; }
}

/** 60-30-10: dominant surface, secondary, 10% vivid accent. */
export function colorBalance(primary: string, accent: string): { dominant: string; secondary: string; vivid: string; shares: [60, 30, 10] } {
  return { dominant: '#FAF7F0', secondary: primary, vivid: accent, shares: [60, 30, 10] };
}

/** Live number animation step (count-up), ease-out, respects reduced motion at call site. */
export function countUpValue(from: number, to: number, progress: number): number {
  const p = Math.min(1, Math.max(0, progress));
  const eased = 1 - Math.pow(1 - p, 3);
  return Math.round((from + (to - from) * eased) * 100) / 100;
}

/** 20-point pre-launch security audit status for this platform (honest). */
export interface AuditItem { ar: string; status: 'protected' | 'partial' | 'open'; noteAr: string }
export const SECURITY_AUDIT_20: AuditItem[] = [
  { ar: 'قفل محاولات الدخول', status: 'partial', noteAr: 'Firebase Auth يحدّ المحاولات؛ لا قفل مخصص عندنا' },
  { ar: 'مفاتيح سرية على الخادم فقط', status: 'protected', noteAr: 'مفتاح ميسر السري مشفر خادمياً خلف علم مغلق، ولا أسرار في المستودع' },
  { ar: 'قفل قاعدة البيانات', status: 'protected', noteAr: 'قواعد Firestore بعزل مؤسسات وصلاحيات' },
  { ar: 'أسعار خادمية', status: 'partial', noteAr: 'الدفع الإلكتروني يعيد التسعير خادمياً؛ الدفع عند الاستلام ينتظر الخادم المؤجل' },
  { ar: 'صلاحيات وفحص ملكية ضد IDOR', status: 'protected', noteAr: 'القواعد تتحقق من المؤسسة والفرع والدور' },
  { ar: 'منع Mass Assignment', status: 'protected', noteAr: 'حقول مسموحة محددة في القواعد والخدمات' },
  { ar: 'منع XSS', status: 'protected', noteAr: 'React يهرب النصوص، وروابط وصور معقمة' },
  { ar: 'منع CSRF', status: 'protected', noteAr: 'مصادقة Firebase برمز لا كوكي جلسة تقليدي' },
  { ar: 'كوكيز آمنة', status: 'protected', noteAr: 'لا كوكيز حساسة من عندنا' },
  { ar: 'توكن محفوظ بأمان', status: 'partial', noteAr: 'Firebase يدير التوكن في المتصفح' },
  { ar: 'تحقق Webhook', status: 'protected', noteAr: 'رمز سري وإعادة جلب ومطابقة مبلغ في خادم الدفع' },
  { ar: 'رفع ملفات آمن', status: 'partial', noteAr: 'حد حجم وأنواع صور محددة ورفض SVG' },
  { ar: 'تخزين سحابي خاص', status: 'partial', noteAr: 'الصور روابط عامة؛ لا ملفات حساسة مخزنة' },
  { ar: 'صد Prompt Injection', status: 'partial', noteAr: 'لا وكيل ذكاء يتصرف ببيانات العملاء' },
  { ar: 'حد صلاحيات وكيل الذكاء', status: 'protected', noteAr: 'لا صلاحيات تلقائية لأي حساب' },
  { ar: 'تجزئة كلمات المرور Argon2id', status: 'partial', noteAr: 'بيد Firebase Auth لا بيدنا' },
  { ar: 'إطفاء Debug في الإنتاج', status: 'protected', noteAr: 'بناء إنتاج بلا أدوات تصحيح ظاهرة' },
  { ar: 'تدقيق سجل Git عن أسرار', status: 'protected', noteAr: 'فُحص المستودع وتاريخه 2027-01-01: لا مفاتيح حقيقية، فقط أمثلة اختبار' },
  { ar: 'سبام الطلبات العامة', status: 'open', noteAr: 'يحتاج App Check لاحقاً' },
  { ar: 'إعادة استخدام كوبون/نقاط', status: 'partial', noteAr: 'عدّ وتدقيق من الطلبات؛ المنع الخادمي الكامل مع الخادم' },
];
