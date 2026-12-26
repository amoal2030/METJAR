import type { PaymentGatewayConfig, PaymentStatus } from '../types/metjar';

/**
 * Moyasar is METJAR's approved customer-payment gateway (chosen
 * 2026-12-26): Saudi-focused, mada + Apple Pay + STC Pay + cards,
 * PCI DSS Level 1, hosted form so card data never touches METJAR,
 * and a clear publishable/secret key split.
 *
 * Safety boundary until the server phase (needs محمد's Blaze/server
 * decision): only the publishable key is stored, test mode only can
 * reach checkout, and test payment is a labelled simulation with no
 * charge. The secret key is never requested, stored in the browser,
 * or written to Firestore; it will live server-side in a secret
 * manager, per organization.
 *
 * Published Firestore rules allow only moyasarStatus
 * not_configured|deferred and a <=140-char moyasarAccountLabel, so
 * the compact config rides in that label (same pattern as the design
 * editor). No rules publish is needed for this foundation.
 */

export const PAYMENT_PROVIDER = 'moyasar' as const;

export function defaultPaymentGateway(): PaymentGatewayConfig {
  return { provider: PAYMENT_PROVIDER, enabled: false, mode: 'test', publishableKey: '' };
}

export function validatePublishableKey(key: string, mode: 'test' | 'live'): string | null {
  const clean = key.trim();
  if (!clean) return 'أدخل المفتاح القابل للنشر من حساب ميسر الخاص بمؤسستك.';
  if (clean.startsWith('sk_')) {
    return 'هذا مفتاح سري! لا تدخله هنا أبداً؛ المطلوب المفتاح القابل للنشر الذي يبدأ بـ pk_.';
  }
  const prefix = mode === 'test' ? 'pk_test_' : 'pk_live_';
  if (!clean.startsWith(prefix) || clean.length < prefix.length + 8 || /\s/.test(clean)) {
    return mode === 'test'
      ? 'مفتاح الاختبار يجب أن يبدأ بـ pk_test_ كما يظهر في لوحة ميسر.'
      : 'المفتاح الحقيقي يجب أن يبدأ بـ pk_live_ كما يظهر في لوحة ميسر.';
  }
  return null;
}

/** Compact label encoding, always within the rules' 140-char cap. */
export function encodePaymentGateway(config: PaymentGatewayConfig): string {
  const encoded = `pay1:${config.mode}:${config.enabled ? 1 : 0}:${config.publishableKey.trim()}`;
  return encoded.slice(0, 140);
}

export function decodePaymentGateway(label: string | undefined): PaymentGatewayConfig | null {
  if (!label || !label.startsWith('pay1:')) return null;
  const [, mode, enabled, ...rest] = label.split(':');
  if (mode !== 'test' && mode !== 'live') return null;
  return {
    provider: PAYMENT_PROVIDER,
    mode,
    enabled: enabled === '1',
    publishableKey: rest.join(':'),
  };
}

/** Electronic checkout is reachable only in enabled test mode for now. */
export function electronicCheckoutAvailable(
  config: PaymentGatewayConfig | null | undefined
): boolean {
  return Boolean(
    config?.enabled && config.mode === 'test' && !validatePublishableKey(config.publishableKey, 'test')
  );
}

export type TestPaymentOutcome = 'paid_test' | 'failed';

/**
 * Published order rules accept only unpaid_cod/cash_on_delivery on
 * create, so the test-payment state rides as a marker appended to
 * notes and is stripped on read. Real paid state will be written by
 * the server webhook phase, never by the browser.
 */
const ORDER_PAYMENT_MARKER = /\s*\[metjar-pay:(paid_test|failed|pending_gateway)\]\s*$/;

export function notesWithPaymentMarker(notes: string, status: PaymentStatus): string {
  const clean = notes.replace(ORDER_PAYMENT_MARKER, '').trim();
  if (status === 'paid_test' || status === 'failed' || status === 'pending_gateway') {
    return `${clean}${clean ? ' ' : ''}[metjar-pay:${status}]`;
  }
  return clean;
}

export function paymentMarkerFromNotes(notes: string): {
  notes: string;
  status: PaymentStatus | null;
} {
  const match = notes.match(ORDER_PAYMENT_MARKER);
  if (!match) return { notes, status: null };
  return {
    notes: notes.replace(ORDER_PAYMENT_MARKER, '').trim(),
    status: match[1] as PaymentStatus,
  };
}
