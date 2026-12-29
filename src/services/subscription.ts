import type { Organization } from '../types/metjar';
import { SUBSCRIPTION_PLANS, type SubscriptionPlanId } from './firestoreDataService';
import { whatsappRequestUrl } from './serviceRequests';

/**
 * Organization subscription lifecycle (محمد, 2026-12-26):
 * - Approving an open-organization request creates the account and a
 *   15-day free trial starts automatically, full platform use.
 * - When the trial or a paid month ends the organization CLOSES and
 *   stays suspended for 30 days (محمد correction 2026-12-26): data
 *   preserved, store and dashboard closed to use and orders, with a
 *   suspension screen, 30-day countdown and WhatsApp renewal. Owner
 *   activation after payment reopens it. After the 30 days there is
 *   NO automatic deletion; the admin sees «انتهى التعليق» and decides.
 * - The platform owner renews for one month per plan, or sets the end
 *   date manually.
 *
 * Persisting subscriptionKind/subscriptionStartsAt/subscriptionEndsAt
 * on the organization doc needs the prepared rules published with his
 * approval. Until then a new organization created after this feature
 * derives its trial from createdAt (+15 days), and organizations
 * created before it have no recorded subscription and are never
 * locked retroactively.
 */
export const TRIAL_DAYS = 15;
export const SUBSCRIPTION_FEATURE_START_ISO = '2026-12-26T15:52:00.000Z';
export const SUBSCRIPTION_WARNING_DAYS = 3;
export const SUSPENSION_DAYS = 30;

export type SubscriptionKind = 'trial' | 'paid';

export interface SubscriptionWindow {
  kind: SubscriptionKind;
  startsAt: string;
  endsAt: string;
}

export interface SubscriptionState {
  /** 'unrecorded' = legacy org before this feature: never locked. */
  status: 'unrecorded' | 'active' | 'expired';
  kind: SubscriptionKind | null;
  startsAt: string | null;
  endsAt: string | null;
  /** Whole days left, rounded up; null when unrecorded. */
  daysRemaining: number | null;
  /** Active but inside the last SUBSCRIPTION_WARNING_DAYS days. */
  warning: boolean;
  /** Closed/suspended: store and dashboard shut to use and orders. */
  locked: boolean;
  /** End of the 30-day suspension after expiry; null while active. */
  suspensionEndsAt: string | null;
  /** Whole suspension days left; 0 once the suspension itself ended. */
  suspensionDaysRemaining: number | null;
  /** Expired and the 30-day suspension also ended: owner decides. */
  suspensionEnded: boolean;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function trialWindow(now: Date = new Date()): SubscriptionWindow {
  return {
    kind: 'trial',
    startsAt: now.toISOString(),
    endsAt: new Date(now.getTime() + TRIAL_DAYS * DAY_MS).toISOString(),
  };
}

/** One calendar month from the later of now / current end (no lost days). */
export function renewalWindow(
  org: Pick<Organization, 'subscriptionEndsAt'>,
  now: Date = new Date()
): SubscriptionWindow {
  const currentEnd = org.subscriptionEndsAt ? Date.parse(org.subscriptionEndsAt) : NaN;
  const start = Number.isFinite(currentEnd) && currentEnd > now.getTime()
    ? new Date(currentEnd)
    : now;
  const end = new Date(start);
  const day = end.getDate();
  end.setDate(1);
  end.setMonth(end.getMonth() + 1);
  const lastDay = new Date(end.getFullYear(), end.getMonth() + 1, 0).getDate();
  end.setDate(Math.min(day, lastDay));
  return { kind: 'paid', startsAt: start.toISOString(), endsAt: end.toISOString() };
}

export function subscriptionState(
  org: Pick<Organization, 'createdAt' | 'subscriptionKind' | 'subscriptionStartsAt' | 'subscriptionEndsAt'>,
  now: Date = new Date()
): SubscriptionState {
  let kind: SubscriptionKind | null =
    org.subscriptionKind === 'trial' || org.subscriptionKind === 'paid'
      ? org.subscriptionKind
      : null;
  let startsAt = org.subscriptionStartsAt ?? null;
  let endsAt = org.subscriptionEndsAt ?? null;

  if (!endsAt) {
    // No recorded end date. New organizations created after this
    // feature derive the 15-day trial from their creation moment
    // (covers creation before the prepared rules are published);
    // older organizations stay unrecorded and are never locked.
    const createdMs = Date.parse(org.createdAt);
    const featureMs = Date.parse(SUBSCRIPTION_FEATURE_START_ISO);
    if (Number.isFinite(createdMs) && createdMs >= featureMs) {
      kind = 'trial';
      startsAt = new Date(createdMs).toISOString();
      endsAt = new Date(createdMs + TRIAL_DAYS * DAY_MS).toISOString();
    } else {
      return {
        status: 'unrecorded',
        kind: null,
        startsAt: null,
        endsAt: null,
        daysRemaining: null,
        warning: false,
        locked: false,
        suspensionEndsAt: null,
        suspensionDaysRemaining: null,
        suspensionEnded: false,
      };
    }
  }

  const endMs = Date.parse(endsAt);
  if (!Number.isFinite(endMs)) {
    return {
      status: 'unrecorded',
      kind: null,
      startsAt: null,
      endsAt: null,
      daysRemaining: null,
      warning: false,
      locked: false,
      suspensionEndsAt: null,
      suspensionDaysRemaining: null,
      suspensionEnded: false,
    };
  }
  const remainingMs = endMs - now.getTime();
  const expired = remainingMs <= 0;
  const daysRemaining = expired ? 0 : Math.ceil(remainingMs / DAY_MS);
  const suspensionEndMs = endMs + SUSPENSION_DAYS * DAY_MS;
  const suspensionRemainingMs = suspensionEndMs - now.getTime();
  return {
    status: expired ? 'expired' : 'active',
    kind,
    startsAt,
    endsAt,
    daysRemaining,
    warning: !expired && daysRemaining <= SUBSCRIPTION_WARNING_DAYS,
    locked: expired,
    suspensionEndsAt: expired ? new Date(suspensionEndMs).toISOString() : null,
    suspensionDaysRemaining: expired
      ? Math.max(0, Math.ceil(suspensionRemainingMs / DAY_MS))
      : null,
    suspensionEnded: expired && suspensionRemainingMs <= 0,
  };
}

export function subscriptionLabelAr(state: SubscriptionState): string {
  if (state.status === 'unrecorded') return 'لا اشتراك مسجل بعد';
  if (state.status === 'expired') {
    if (state.suspensionEnded) return 'انتهى التعليق — بانتظار قرار صاحب المنصة';
    return `مغلقة تحت التعليق — باقي ${state.suspensionDaysRemaining} يوم من 30`;
  }
  return state.kind === 'trial'
    ? `تجربة مجانية — باقي ${state.daysRemaining} يوم`
    : `اشتراك مفعّل — باقي ${state.daysRemaining} يوم`;
}

export function subscriptionRenewalRequestUrl(input: {
  orgName: string;
  planId: SubscriptionPlanId;
  state: SubscriptionState;
}): string {
  const plan = SUBSCRIPTION_PLANS.find((p) => p.id === input.planId);
  return whatsappRequestUrl([
    'طلب تجديد اشتراك مؤسسة في موقعي الإلكتروني',
    `المؤسسة: ${input.orgName}`,
    `الباقة: ${plan?.nameAr ?? input.planId}${plan?.monthlyPriceSar ? ` (${plan.monthlyPriceSar} ر.س شهرياً)` : ' (سعر مخصص)'}`,
    input.state.endsAt
      ? `انتهت مدتي في: ${input.state.endsAt.slice(0, 10)}`
      : 'أرغب بتفعيل الاشتراك.',
    'أرجو إرسال تفاصيل الدفع وتفعيل الاشتراك شهراً بعد الدفع وإعادة فتح مؤسستي المعلّقة، بياناتي محفوظة.',
  ]);
}
