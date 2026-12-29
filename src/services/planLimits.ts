import type { Organization, Product } from '../types/metjar';
import { SUBSCRIPTION_PLANS, type SubscriptionPlanId } from './firestoreDataService';
import { whatsappRequestUrl } from './serviceRequests';

/**
 * Plan limits (محمد, 2026-12-26): products follow the plan too —
 * active products 500 starter / 3,000 business / 10,000 professional /
 * enterprise by agreement; branches 1/3/5; employees 2/10/25.
 * The platform owner can change an organization's plan or override its
 * limits manually. Persisting planId/limits on the organization doc
 * needs the prepared rules (org shape) published with his approval;
 * until then organizations without a recorded plan count as starter.
 */
export interface PlanLimits {
  products: number | null;
  branches: number | null;
  employees: number | null;
}

export const PLAN_LIMITS: Record<SubscriptionPlanId, PlanLimits> = {
  starter: { products: 500, branches: 1, employees: 2 },
  business: { products: 3000, branches: 3, employees: 10 },
  professional: { products: 10000, branches: 5, employees: 25 },
  enterprise: { products: null, branches: null, employees: null },
};

export function orgPlanId(org: Pick<Organization, 'planId'>): SubscriptionPlanId {
  return org.planId && org.planId in PLAN_LIMITS ? org.planId : 'starter';
}

export function orgLimits(org: Organization): PlanLimits {
  const base = PLAN_LIMITS[orgPlanId(org)];
  return {
    products: org.productLimit ?? base.products,
    branches: org.branchLimit ?? base.branches,
    employees: org.employeeLimit ?? base.employees,
  };
}

/** «منتج نشط» = available and visible in the store. */
export function isActiveProduct(p: Pick<Product, 'isAvailable' | 'isVisibleInStore'>): boolean {
  return p.isAvailable && p.isVisibleInStore;
}

export function activeProductCount(products: Product[], orgId: string): number {
  return products.filter((p) => p.orgId === orgId && isActiveProduct(p)).length;
}

/** Would saving this product push active products past the limit? */
export function exceedsProductLimit(
  org: Organization,
  products: Product[],
  candidate: { id?: string; isAvailable: boolean; isVisibleInStore: boolean }
): boolean {
  const limit = orgLimits(org).products;
  if (limit === null || !isActiveProduct(candidate)) return false;
  const others = products.filter(
    (p) => p.orgId === org.id && p.id !== candidate.id && isActiveProduct(p)
  ).length;
  return others + 1 > limit;
}

export function planUpgradeRequestUrl(input: {
  orgName: string;
  currentPlanId: SubscriptionPlanId;
  activeProducts: number;
  limit: number | null;
}): string {
  const current = SUBSCRIPTION_PLANS.find((p) => p.id === input.currentPlanId);
  const idx = SUBSCRIPTION_PLANS.findIndex((p) => p.id === input.currentPlanId);
  const next = SUBSCRIPTION_PLANS[idx + 1];
  return whatsappRequestUrl([
    'طلب ترقية باقة / زيادة منتجات في موقعي الإلكتروني',
    `المؤسسة: ${input.orgName}`,
    `الباقة الحالية: ${current?.nameAr ?? input.currentPlanId}${current?.monthlyPriceSar ? ` (${current.monthlyPriceSar} ر.س شهرياً)` : ''}`,
    `المنتجات النشطة: ${input.activeProducts}${input.limit !== null ? ` من حد ${input.limit}` : ''}`,
    next
      ? `أرغب بالترقية إلى ${next.nameAr}${next.monthlyPriceSar ? ` (${next.monthlyPriceSar} ر.س شهرياً)` : ' (سعر مخصص)'} أو زيادة منتجات مدفوعة، أرجو إرسال التفاصيل.`
      : 'أرغب بزيادة منتجات مدفوعة، أرجو إرسال السعر.',
  ]);
}
