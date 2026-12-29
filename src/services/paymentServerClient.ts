import { getFirebaseServices } from './firebaseClient';
import { paymentServerEnabled } from './paymentGateway';
import type { CartSelectionInput } from './pricingEngine';

/**
 * Browser client for the prepared Cloud Functions payment server.
 * Every call is gated by VITE_PAYMENT_SERVER_ENABLED, which stays false
 * until محمد enables Blaze and explicitly approves deploying functions
 * and rules. Card data is collected only by Moyasar's hosted form and
 * sent directly to Moyasar; it never passes through موقعي الإلكتروني.
 */
export const PAYMENT_FUNCTIONS_REGION = 'europe-west2';

export interface CreateServerPaymentInput {
  orgId: string;
  storeSlug: string;
  branchId: string;
  fulfillmentType: 'pickup' | 'delivery';
  customerName: string;
  customerPhone: string;
  customerAddress: string;
  notes: string;
  idempotencyKey: string;
  cartItems: CartSelectionInput[];
}

export interface ServerPaymentIntent {
  orderId: string;
  orderNumber: string;
  attemptId?: string;
  intentId?: string;
  clientSecret?: string;
  amountHalalas?: number;
  currency?: string;
  publishableKey?: string;
  mode?: 'test' | 'live';
  callbackUrl?: string;
  grandTotal?: number;
  alreadyPaid?: boolean;
}

async function callFunction<T>(name: string, data: Record<string, unknown>): Promise<T> {
  if (!paymentServerEnabled()) {
    throw new Error('خادم الدفع الحقيقي غير مفعّل بعد؛ المتاح الآن وضع الاختبار بلا خصم أو الدفع عند الاستلام.');
  }
  const services = getFirebaseServices();
  if (!services) throw new Error('تعذر الاتصال بخادم الدفع؛ حدّث الصفحة وحاول مجدداً.');
  const { getFunctions, httpsCallable } = await import('firebase/functions');
  const functions = getFunctions(services.app, PAYMENT_FUNCTIONS_REGION);
  try {
    const result = await httpsCallable(functions, name)(data);
    return result.data as T;
  } catch (error) {
    const message = error instanceof Error ? error.message : '';
    // Callable errors carry the Arabic message written by the function.
    throw new Error(message && /[\u0600-\u06FF]/.test(message)
      ? message
      : 'تعذر إتمام عملية الدفع خادمياً؛ حاول مجدداً أو اختر الدفع عند الاستلام.');
  }
}

export function createServerPayment(input: CreateServerPaymentInput): Promise<ServerPaymentIntent> {
  return callFunction<ServerPaymentIntent>('createMoyasarPayment', { ...input });
}

export function verifyServerPayment(orgId: string, paymentId: string): Promise<{
  orderId: string;
  orderNumber: string;
  paymentStatus: string;
}> {
  return callFunction('verifyMoyasarPayment', { orgId, paymentId });
}

export function saveMoyasarSecretOnServer(input: {
  orgId: string;
  mode: 'test' | 'live';
  secretKey: string;
  webhookToken: string;
}): Promise<{ configured: boolean; mode: 'test' | 'live'; webhookConfigured: boolean }> {
  return callFunction('saveMoyasarSecret', { ...input });
}

export function getMoyasarServerStatus(orgId: string): Promise<{
  configured: boolean;
  mode: 'test' | 'live' | null;
  webhookConfigured: boolean;
  updatedAt: string | null;
}> {
  return callFunction('getMoyasarServerStatus', { orgId });
}

export function refundServerPayment(input: {
  orgId: string;
  orderId: string;
  amountSar?: number;
  reason?: string;
  idempotencyKey: string;
}): Promise<{ orderId: string; paymentStatus: string; refundedHalalas?: number; duplicate?: boolean }> {
  return callFunction('refundMoyasarPayment', { ...input });
}

declare global {
  interface Window {
    Moyasar?: { init: (config: Record<string, unknown>) => void };
  }
}

function envValue(name: string): string {
  const env = ((import.meta as { env?: Record<string, string | undefined> }).env ?? {}) as Record<string, string | undefined>;
  return env[name]?.trim() ?? '';
}

let moyasarAssetsPromise: Promise<void> | null = null;

/**
 * Moyasar form asset URLs are build-time configuration copied from
 * Moyasar's official form documentation at deployment time (form
 * v2.3.0+ is required for Payment Intent support). Keeping them out of
 * the current build means no payment script loads before activation.
 */
export function loadMoyasarFormAssets(): Promise<void> {
  if (window.Moyasar) return Promise.resolve();
  if (moyasarAssetsPromise) return moyasarAssetsPromise;
  const jsUrl = envValue('VITE_MOYASAR_FORM_JS_URL');
  const cssUrl = envValue('VITE_MOYASAR_FORM_CSS_URL');
  if (!jsUrl) {
    return Promise.reject(new Error('نموذج دفع ميسر غير مهيأ في هذا البناء بعد.'));
  }
  moyasarAssetsPromise = new Promise<void>((resolve, reject) => {
    if (cssUrl && !document.querySelector('link[data-metjar-moyasar-css]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = cssUrl;
      link.dataset.metjarMoyasarCss = '1';
      document.head.appendChild(link);
    }
    const script = document.createElement('script');
    script.src = jsUrl;
    script.async = true;
    script.onload = () => (window.Moyasar ? resolve() : reject(new Error('تعذر تحميل نموذج دفع ميسر.')));
    script.onerror = () => reject(new Error('تعذر تحميل نموذج دفع ميسر؛ تحقق من الاتصال وحاول مجدداً.'));
    document.head.appendChild(script);
  });
  return moyasarAssetsPromise;
}

export async function initMoyasarIntentForm(params: {
  element: HTMLElement;
  intent: ServerPaymentIntent;
  description: string;
  language: 'ar' | 'en';
}): Promise<void> {
  const { intent } = params;
  if (!intent.intentId || !intent.clientSecret || !intent.publishableKey || !intent.amountHalalas || !intent.callbackUrl) {
    throw new Error('نية دفع ميسر غير مكتملة؛ حاول مجدداً.');
  }
  await loadMoyasarFormAssets();
  params.element.innerHTML = '';
  window.Moyasar!.init({
    element: params.element,
    amount: intent.amountHalalas,
    currency: intent.currency ?? 'SAR',
    description: params.description,
    publishable_api_key: intent.publishableKey,
    callback_url: intent.callbackUrl,
    methods: ['creditcard', 'applepay', 'stcpay'],
    supported_networks: ['mada', 'visa', 'mastercard', 'amex', 'unionpay'],
    language: params.language,
    use_payment_intent: true,
    payment_intent: { id: intent.intentId, client_secret: intent.clientSecret },
    apple_pay: { validate_merchant_url: 'https://api.moyasar.com/v1/applepay/initiate' },
  });
}
