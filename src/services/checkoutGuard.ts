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
