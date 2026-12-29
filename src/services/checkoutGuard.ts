import type { UserSession } from '../types/metjar';

/**
 * Mirrors firestore.rules order-create authorization exactly:
 * - current sign-in provider is Google, OR
 * - email is actually verified AND the account is employee/org-manager
 *   of this same organization.
 *
 * Linked providers do NOT count: an account linked to Google but
 * currently signed in with an unverified email/password is denied by
 * the rules (token sign_in_provider = password, email_verified =
 * false), so checkout must block it before attempting the write.
 */
export type CheckoutBlockReason = 'guest' | 'unverified-email' | 'google-required';

export interface CheckoutEligibility {
  allowed: boolean;
  reason?: CheckoutBlockReason;
  messageAr?: string;
}

export function checkoutEligibility(
  session: UserSession | null,
  orgId: string
): CheckoutEligibility {
  if (!session) {
    return {
      allowed: false,
      reason: 'guest',
      messageAr: 'سجّل الدخول بحساب Google لإتمام الطلب.',
    };
  }
  if (session.signInProvider === 'google.com') return { allowed: true };

  const rawVerified = session.rawEmailVerified ?? session.emailVerified;
  const isOrgStaff =
    (session.role === 'employee' || session.role === 'organization_manager') &&
    session.orgId === orgId;
  if (rawVerified && isOrgStaff) return { allowed: true };

  if (!rawVerified) {
    return {
      allowed: false,
      reason: 'unverified-email',
      messageAr:
        'بريدك الإلكتروني غير موثّق بعد، فلا يمكن إرسال الطلب بهذا الحساب. أكّد بريدك من رابط التحقق، أو سجّل الدخول بحساب Google ثم حاول مجدداً.',
    };
  }
  return {
    allowed: false,
    reason: 'google-required',
    messageAr:
      'إتمام الطلب للعملاء يكون بتسجيل الدخول بحساب Google. سجّل الدخول عبر Google ثم حاول مجدداً.',
  };
}

/** Arabic, customer-safe message for a denied order write. */
export const ORDER_PERMISSION_DENIED_AR =
  'لم نتمكن من إرسال طلبك بحسابك الحالي. تأكد أن بريدك موثّق، أو سجّل الدخول بحساب Google ثم حاول مجدداً. سلتك محفوظة كما هي.';

/**
 * POS cashier sale eligibility (محمد 2026-12-29): a sale rung up by
 * the organization's own manager, or an employee authorized for
 * order-status work on that branch, is NOT a customer checkout, so
 * the customer email-verification / Google guard must not block it.
 * Identity comes from the session resolved from the users/{uid}
 * record (never self-claimed), and firestore.rules re-checks the
 * same record server-side for POS-marked orders only — a regular
 * customer cannot claim to be a cashier.
 */
export function posSaleEligibility(
  session: UserSession | null,
  orgId: string,
  branchId: string
): CheckoutEligibility {
  const denied: CheckoutEligibility = {
    allowed: false,
    reason: 'google-required',
    messageAr:
      'بيع الكاشير يكون بحساب مدير المؤسسة أو موظف مخوّل بتغيير حالة الطلبات في هذا الفرع. سجّل الدخول بذلك الحساب ثم حاول مجدداً. سلة البيع محفوظة كما هي.',
  };
  // Platform owner viewing the org may ring a sale too (rules name
  // him explicitly for POS-marked pickup orders); his session has
  // orgId null by design, so check the role before the org binding.
  if (session?.role === 'platform_admin') return { allowed: true };
  if (!session || session.orgId !== orgId) return denied;
  if (session.role === 'organization_manager') return { allowed: true };
  if (
    session.role === 'employee' &&
    session.permissions.includes('orders.update_status') &&
    (session.branchIds.length === 0 || session.branchIds.includes(branchId))
  ) {
    return { allowed: true };
  }
  return denied;
}

/** Arabic message for a denied POS sale write (never mentions email). */
export const POS_PERMISSION_DENIED_AR =
  'لم نتمكن من إتمام البيع بحسابك الحالي. تأكد أن حسابك مدير هذه المؤسسة أو موظف مخوّل فيها، ثم حاول مجدداً. سلة البيع محفوظة كما هي.';
