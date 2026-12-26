import type { Raw } from './core';

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export class MoyasarError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(message: string, status: number, code = '') {
    super(message);
    this.name = 'MoyasarError';
    this.status = status;
    this.code = code;
  }
}

function basicAuth(secretKey: string): string {
  return `Basic ${Buffer.from(`${secretKey}:`, 'utf8').toString('base64')}`;
}

/**
 * Server-only Moyasar REST client. Card data is never sent here: the
 * function creates a Payment Intent with the amount locked server-side,
 * and Moyasar's hosted form fulfills it directly from the browser.
 */
export class MoyasarClient {
  constructor(
    private readonly secretKey: string,
    private readonly fetchImpl: FetchLike = fetch,
    private readonly baseUrl = 'https://api.moyasar.com/v1'
  ) {}

  private async request(path: string, init: RequestInit = {}): Promise<Raw> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        ...init,
        headers: {
          Authorization: basicAuth(this.secretKey),
          Accept: 'application/json',
          ...(init.body ? { 'Content-Type': 'application/json' } : {}),
          ...(init.headers ?? {}),
        },
      });
    } catch {
      throw new MoyasarError('تعذر الاتصال بميسر؛ حاول مجدداً.', 503, 'network_error');
    }
    const text = await response.text();
    let body: Raw = {};
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      body = {};
    }
    if (!response.ok) {
      const code = typeof body.type === 'string' ? body.type : typeof body.code === 'string' ? body.code : '';
      throw new MoyasarError('رفضت ميسر العملية؛ تحقق من إعدادات بوابة الدفع ثم حاول مجدداً.', response.status, code);
    }
    return body;
  }

  createPaymentIntent(input: {
    amountHalalas: number;
    currency: string;
    description: string;
    callbackUrl: string;
    metadata: Record<string, string>;
  }): Promise<Raw> {
    return this.request('/payment_intents', {
      method: 'POST',
      body: JSON.stringify({
        amount: input.amountHalalas,
        currency: input.currency,
        description: input.description,
        callback_url: input.callbackUrl,
        metadata: input.metadata,
      }),
    });
  }

  fetchPayment(paymentId: string): Promise<Raw> {
    return this.request(`/payments/${encodeURIComponent(paymentId)}`, { method: 'GET' });
  }

  refundPayment(paymentId: string, amountHalalas: number): Promise<Raw> {
    return this.request(`/payments/${encodeURIComponent(paymentId)}/refund`, {
      method: 'POST',
      body: JSON.stringify({ amount: amountHalalas }),
    });
  }
}
