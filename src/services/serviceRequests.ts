import { METJAR_WHATSAPP_NUMBER, SUBSCRIPTION_PLANS, type SubscriptionPlanId } from './firestoreDataService';

/**
 * Paid add-on requests (محمد, 2026-12-26): extra branch, automatic
 * product photos (5 SAR), premium/custom template. No real payment is
 * implemented; the organization sends a request to the platform owner
 * on WhatsApp and activation is manual after payment, exactly like
 * subscription activation today. Recorded activation in Firestore
 * needs new rules (serviceRequests) — prepared, awaiting approval.
 */

export const AUTO_IMAGES_FEE_SAR = 5;

export function extraBranchFeeSar(planId: SubscriptionPlanId): number | null {
  return SUBSCRIPTION_PLANS.find((p) => p.id === planId)?.extraBranchFeeSar ?? null;
}

export function extraBranchFeeLabelAr(planId: SubscriptionPlanId): string {
  const fee = extraBranchFeeSar(planId);
  return fee === null ? 'بالاتفاق مع صاحب المنصة' : `${fee} ر.س شهرياً`;
}

export function whatsappRequestUrl(lines: string[]): string {
  return `https://wa.me/${METJAR_WHATSAPP_NUMBER}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function branchRequestUrl(input: {
  orgName: string;
  storeName?: string;
  planId: SubscriptionPlanId;
  branchName: string;
  city?: string;
  currentBranches: number;
}): string {
  const plan = SUBSCRIPTION_PLANS.find((p) => p.id === input.planId);
  return whatsappRequestUrl([
    'طلب إضافة فرع في موقعي الإلكتروني',
    `المؤسسة: ${input.orgName}`,
    ...(input.storeName ? [`المتجر: ${input.storeName}`] : []),
    `الباقة: ${plan?.nameAr ?? input.planId}`,
    `الفروع الحالية: ${input.currentBranches}`,
    `الفرع الجديد: ${input.branchName}${input.city ? ` — ${input.city}` : ''}`,
    `رسوم الفرع الإضافي حسب الباقة: ${extraBranchFeeLabelAr(input.planId)}`,
    'أرجو التفعيل بعد إتمام الدفع، والفرع يبدأ فارغاً بلا منتجات.',
  ]);
}

export function autoImagesRequestUrl(input: { orgName: string; storeName?: string; productCount: number }): string {
  return whatsappRequestUrl([
    'طلب تفعيل إضافة صور للمنتجات تلقائياً في موقعي الإلكتروني',
    `المؤسسة: ${input.orgName}`,
    ...(input.storeName ? [`المتجر: ${input.storeName}`] : []),
    `عدد المنتجات: ${input.productCount}`,
    `المبلغ: ${AUTO_IMAGES_FEE_SAR} ر.س للتشغيل الواحد (يستهلك من قراءات قاعدة البيانات اليومية)`,
    'أرجو التفعيل بعد إتمام الدفع.',
  ]);
}

export function premiumTemplateRequestUrl(input: {
  orgName: string;
  storeName?: string;
  kind: 'premium' | 'custom';
  notes?: string;
}): string {
  return whatsappRequestUrl([
    input.kind === 'premium'
      ? 'طلب قالب تصميم ممتاز في موقعي الإلكتروني'
      : 'طلب تخصيص قالب متجر في موقعي الإلكتروني',
    `المؤسسة: ${input.orgName}`,
    ...(input.storeName ? [`المتجر: ${input.storeName}`] : []),
    ...(input.notes?.trim() ? [`ملاحظات التصميم: ${input.notes.trim()}`] : []),
    'أرجو إرسال السعر حسب التصميم المطلوب.',
  ]);
}

/** Branch request payload rides in serviceRequests.details so the
 * platform owner creates exactly what the organization asked for. */
export interface ExtraBranchRequestDetails {
  branchName: string;
  city: string;
  syncSourceBranchId: string; // '' = starts empty (default)
  syncSourceBranchName: string;
}
export function extraBranchRequestDetails(d: ExtraBranchRequestDetails): string {
  return [
    `طلب فرع إضافي: ${d.branchName}`,
    d.city ? `المدينة: ${d.city}` : '',
    d.syncSourceBranchId
      ? `المزامنة: من فرع ${d.syncSourceBranchName} (${d.syncSourceBranchId})`
      : 'المزامنة: يبدأ فارغاً بلا منتجات',
  ].filter(Boolean).join(' · ').slice(0, 1000);
}
export function parseExtraBranchRequestDetails(details: string): ExtraBranchRequestDetails {
  const name = details.match(/طلب فرع إضافي:\s*([^·]+)/)?.[1]?.trim() ?? '';
  const city = details.match(/المدينة:\s*([^·]+)/)?.[1]?.trim() ?? '';
  const sync = details.match(/المزامنة:\s*من فرع\s*(.+?)\s*\(([^)]+)\)/);
  return {
    branchName: name,
    city,
    syncSourceBranchId: sync?.[2]?.trim() ?? '',
    syncSourceBranchName: sync?.[1]?.trim() ?? '',
  };
}
export function autoImagesRequestDetails(productCount: number): string {
  return `طلب تشغيل إضافة صور للمنتجات تلقائياً (${AUTO_IMAGES_FEE_SAR} ر.س) · المنتجات: ${productCount}`;
}

/** Mobile app request (محمد 2026-12-26): the organization asks for
 * its storefront wrapped with Flutter and published under its own
 * name. Store fees are shown exactly as محمد stated them; موقعي الإلكتروني
 * wrapping/publishing service fee is agreed on WhatsApp — never
 * invented here. */
export type MobileAppPlatform = 'android' | 'ios' | 'both';
export const GOOGLE_PLAY_FEE_LABEL_AR = '25 ريالاً لمدة سنة';
export const APPLE_STORE_FEE_LABEL_AR = '99 دولاراً لمدة سنة';
export const MOBILE_APP_SERVICE_FEE_LABEL_AR = 'رسوم خدمة سنوية تُحدد عند الطلب واتساب';

export function mobileAppPlatformLabelAr(platform: MobileAppPlatform): string {
  return platform === 'android' ? 'أندرويد (Google Play)' : platform === 'ios' ? 'آيفون (App Store)' : 'أندرويد وآيفون معاً';
}
export function mobileAppStoreFeesAr(platform: MobileAppPlatform): string[] {
  const fees: string[] = [];
  if (platform === 'android' || platform === 'both') fees.push(`Google Play: ${GOOGLE_PLAY_FEE_LABEL_AR}`);
  if (platform === 'ios' || platform === 'both') fees.push(`Apple App Store: ${APPLE_STORE_FEE_LABEL_AR}`);
  return fees;
}
export interface MobileAppRequestInput {
  orgName: string;
  storeName?: string;
  platform: MobileAppPlatform;
  appName: string;
  iconUrl?: string;
  description?: string;
  storeAccount?: string;
  notes?: string;
}
export function mobileAppRequestDetails(input: MobileAppRequestInput): string {
  return [
    `طلب تطبيق جوال: ${input.appName}`,
    `المنصة: ${mobileAppPlatformLabelAr(input.platform)}`,
    'النشر: في حساب مطوّر موقعي الإلكتروني',
    `الرسوم: ${MOBILE_APP_SERVICE_FEE_LABEL_AR}`,
    input.iconUrl?.trim() ? `الأيقونة: ${input.iconUrl.trim()}` : '',
    input.description?.trim() ? `الوصف: ${input.description.trim()}` : '',
    input.notes?.trim() ? `ملاحظات: ${input.notes.trim()}` : '',
  ].filter(Boolean).join(' · ').slice(0, 1000);
}
export function mobileAppRequestUrl(input: MobileAppRequestInput): string {
  return whatsappRequestUrl([
    'طلب تطبيق جوال لمتجري في موقعي الإلكتروني',
    `المؤسسة: ${input.orgName}`,
    ...(input.storeName ? [`المتجر: ${input.storeName}`] : []),
    `اسم التطبيق: ${input.appName}`,
    `المنصة: ${mobileAppPlatformLabelAr(input.platform)}`,
    'النشر في حساب مطوّر موقعي الإلكتروني، ولا أحتاج حساب مطوّر خاصاً',
    MOBILE_APP_SERVICE_FEE_LABEL_AR,
    ...(input.iconUrl?.trim() ? [`رابط الأيقونة: ${input.iconUrl.trim()}`] : []),
    ...(input.description?.trim() ? [`وصف التطبيق: ${input.description.trim()}`] : []),
    ...(input.notes?.trim() ? [`ملاحظات: ${input.notes.trim()}`] : []),
    'أرجو تغليف موقع متجري بفلاتر ونشره في حساب مطوّر موقعي الإلكتروني، وإخباري برسوم الخدمة السنوية.',
  ]);
}
export function mobileAppStatusLabelAr(status: string): string {
  return status === 'pending' ? 'بانتظار الاتفاق والدفع'
    : status === 'approved' ? 'قيد التغليف والنشر'
    : status === 'activated' ? 'نُشر التطبيق'
    : status === 'rejected' ? 'مرفوض' : status;
}

/** POS cashier add-on (محمد 2026-12-28): a paid extra service for
 * EVERY activity at 40 SAR/month, request-only like the extra
 * branch — the organization requests it, محمد activates it from his
 * panel after payment, never self-activated. Organizations that
 * already existed before this decision keep the cashier open
 * (grandfathered) so nobody is locked suddenly without notice. */
export const POS_FEE_SAR_MONTHLY = 40;
export const POS_FEE_LABEL_AR = `${POS_FEE_SAR_MONTHLY} ر.س شهرياً`;
export const POS_GRANDFATHER_BEFORE = '2026-12-28';

export type PosAccess = 'grandfathered' | 'activated' | 'pending' | 'none';
export function posAccess(
  orgCreatedAt: string | undefined,
  requests: { kind: string; status: string }[]
): PosAccess {
  if (requests.some((r) => r.kind === 'pos_cashier' && r.status === 'activated')) return 'activated';
  if (orgCreatedAt && orgCreatedAt.slice(0, 10) < POS_GRANDFATHER_BEFORE) return 'grandfathered';
  if (requests.some((r) => r.kind === 'pos_cashier' && (r.status === 'pending' || r.status === 'approved'))) return 'pending';
  return 'none';
}
export function posRequestDetails(feeSar: number = POS_FEE_SAR_MONTHLY): string {
  return `طلب تفعيل الكاشير POS (خدمة إضافية ${feeSar} ر.س شهرياً) · يُفعَّل بعد الدفع وتفعيل صاحب المنصة`;
}
export function posRequestUrl(input: { orgName: string; storeName?: string; feeSar?: number }): string {
  const fee = input.feeSar ?? POS_FEE_SAR_MONTHLY;
  return whatsappRequestUrl([
    'طلب تفعيل الكاشير POS في موقعي الإلكتروني',
    `المؤسسة: ${input.orgName}`,
    ...(input.storeName ? [`المتجر: ${input.storeName}`] : []),
    `الرسوم: ${fee} ر.س شهرياً (خدمة إضافية، ليست ضمن الباقة)`,
    'أرجو التفعيل بعد إتمام الدفع.',
  ]);
}
export function posStatusLabelAr(status: string): string {
  return status === 'pending' ? 'بانتظار الدفع'
    : status === 'approved' ? 'بانتظار تفعيل صاحب المنصة'
    : status === 'activated' ? 'الكاشير مفعّل'
    : status === 'rejected' ? 'مرفوض' : status;
}
