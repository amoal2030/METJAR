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
  return fee === null ? 'بالاتفاق مع صاحب مِتجار' : `${fee} ر.س شهرياً`;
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
    'طلب إضافة فرع في مِتجار',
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
    'طلب تفعيل إضافة صور للمنتجات تلقائياً في مِتجار',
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
      ? 'طلب قالب تصميم ممتاز في مِتجار'
      : 'طلب تخصيص قالب متجر في مِتجار',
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
