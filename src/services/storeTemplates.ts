import type { StoreThemePalette } from '../types/metjar';

/**
 * Template gallery (محمد, 2026-12-26): the organization picks the
 * template that suits it in «بيانات متجرك وشكله». The standard
 * template is free and applies immediately. A paid template is only
 * a request: it never reaches the customer storefront until payment
 * is confirmed and the METJAR platform owner activates it from the
 * platform dashboard (serviceRequests: pending → approved →
 * activated; activation is what applies the palette to the store).
 * No price was set by محمد, so none is invented.
 */

export interface PaidStoreTemplate {
  id: string;
  nameAr: string;
  nameEn: string;
  descAr: string;
  descEn: string;
  kind: 'premium_template' | 'custom_template';
  /** Null for fully custom design: palette is agreed with the owner. */
  palette: StoreThemePalette | null;
}

export const PAID_STORE_TEMPLATES: PaidStoreTemplate[] = [
  {
    id: 'premium-royal',
    nameAr: 'الملكي الأسود والذهبي',
    nameEn: 'Royal black & gold',
    descAr: 'تصميم ممتاز فاخر بألوان ملكية داكنة ولمسات ذهبية بارزة.',
    descEn: 'A premium luxury design in dark royal tones with bold gold.',
    kind: 'premium_template',
    palette: { primary: '#0B0B0F', secondary: '#1C1A24', accent: '#D4AF37', surface: '#F7F2E7', acceptedFromLogo: false },
  },
  {
    id: 'premium-pearl',
    nameAr: 'اللؤلؤي الفاتح',
    nameEn: 'Pearl light',
    descAr: 'تصميم ممتاز فاتح ونظيف، يناسب الصيدليات والمخابز والحلويات.',
    descEn: 'A premium clean light design for pharmacies, bakeries and sweets.',
    kind: 'premium_template',
    palette: { primary: '#334155', secondary: '#64748B', accent: '#B08D57', surface: '#FFFFFF', acceptedFromLogo: false },
  },
  {
    id: 'premium-oasis',
    nameAr: 'الواحة الخضراء',
    nameEn: 'Green oasis',
    descAr: 'تصميم ممتاز أخضر غني، يناسب المقاهي والمنتجات الصحية والبقالات.',
    descEn: 'A premium rich green design for cafes, healthy food and groceries.',
    kind: 'premium_template',
    palette: { primary: '#052E22', secondary: '#0B5340', accent: '#D9A441', surface: '#F2F7F0', acceptedFromLogo: false },
  },
  {
    id: 'custom-design',
    nameAr: 'تخصيص خاص بهوية متجرك',
    nameEn: 'Custom design for your brand',
    descAr: 'تصميم يُبنى على هوية متجرك وشعارك بالاتفاق مع صاحب مِتجار.',
    descEn: 'A design built around your store identity, agreed with the owner.',
    kind: 'custom_template',
    palette: null,
  },
];

export const TEMPLATE_PRICE_LABEL_AR = 'السعر حسب القالب/التصميم';
export const TEMPLATE_PRICE_LABEL_EN = 'Price by template/design';

export type TemplateRequestStatus = 'pending' | 'approved' | 'rejected' | 'activated';

export interface TemplateRequestLike {
  kind: string;
  details: string;
  status: TemplateRequestStatus;
  createdAt?: string;
}

/** Details are stored in the existing serviceRequests.details string
 * (prepared rules), so no rules change is needed for the template id. */
export function templateRequestDetails(template: PaidStoreTemplate, notes?: string): string {
  const base = `templateId=${template.id}; templateName=${template.nameAr}`;
  const clean = notes?.trim();
  return clean ? `${base}; notes=${clean}`.slice(0, 1000) : base;
}

export function templateIdFromDetails(details: string): string | null {
  const match = /(?:^|;\s*)templateId=([a-z0-9-]+)/i.exec(details);
  return match ? match[1] : null;
}

export type TemplateState =
  | 'available'
  | 'awaiting_payment'
  | 'awaiting_activation'
  | 'active'
  | 'rejected';

export const TEMPLATE_STATE_LABELS: Record<TemplateState, { ar: string; en: string }> = {
  available: { ar: 'متاح للطلب', en: 'Available to request' },
  awaiting_payment: { ar: 'بانتظار الدفع', en: 'Awaiting payment' },
  awaiting_activation: { ar: 'بانتظار تفعيل صاحب المنصة', en: 'Awaiting platform-owner activation' },
  active: { ar: 'مفعّل', en: 'Active' },
  rejected: { ar: 'مرفوض — يمكنك الطلب مجدداً', en: 'Rejected — you may request again' },
};

/**
 * Latest request for this template decides its state. A paid template
 * counts as active only after owner activation, never on selection.
 */
export function templateStateFor(
  requests: TemplateRequestLike[],
  templateId: string
): TemplateState {
  const mine = requests
    .filter(
      (r) =>
        (r.kind === 'premium_template' || r.kind === 'custom_template') &&
        templateIdFromDetails(r.details) === templateId
    )
    .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
  const latest = mine[0];
  if (!latest) return 'available';
  switch (latest.status) {
    case 'pending':
      return 'awaiting_payment';
    case 'approved':
      return 'awaiting_activation';
    case 'activated':
      return 'active';
    case 'rejected':
      return 'rejected';
  }
}

export function paidTemplateById(id: string | null): PaidStoreTemplate | null {
  return PAID_STORE_TEMPLATES.find((t) => t.id === id) ?? null;
}
