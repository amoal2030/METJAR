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

export type TemplateLayout = 'classic' | 'royal' | 'pearl' | 'oasis' | 'modern';
export const TEMPLATE_LAYOUTS: TemplateLayout[] = ['classic','royal','pearl','oasis','modern'];
export const TEMPLATE_LAYOUT_LABELS: Record<TemplateLayout,{ar:string;en:string;shapeAr:string}> = {
  classic:{ar:'العادي الكلاسيكي',en:'Classic standard',shapeAr:'ترويسة بيضاء وهيرو داكن وبطاقات كلاسيكية'},
  royal:{ar:'الملكي الفاخر',en:'Royal luxury',shapeAr:'ترويسة داكنة وهيرو متمركز بإطار ذهبي مزدوج وبطاقات عريضة'},
  pearl:{ar:'اللؤلؤي النظيف',en:'Pearl clean',shapeAr:'هيرو فاتح مضغوط وشبكة منتجات خفيفة كثيفة وبطاقات ناعمة'},
  oasis:{ar:'الواحة الطبيعية',en:'Oasis natural',shapeAr:'هيرو بقوس طبيعي وبطاقات ورقية الانحناء وعروض أولاً'},
  modern:{ar:'الحديث الداكن',en:'Modern dark',shapeAr:'صفحة داكنة وبطاقات بارزة وتصنيفات جانبية على الشاشات الواسعة'},
};

export interface PaidStoreTemplate {
  id: string;
  layout: TemplateLayout;
  font: TemplateFont;
  sectionOrder: TemplateSectionOrder;
  cardStyle: TemplateCardStyle;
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
    layout: 'royal', font: 'serif', sectionOrder: 'featured-first', cardStyle: 'elevated',
    nameAr: 'الملكي الأسود والذهبي',
    nameEn: 'Royal black & gold',
    descAr: 'شكل جاهز فاخر: ترويسة داكنة، هيرو متمركز بإطار ذهبي مزدوج، بطاقات منتجات عريضة وخط كلاسيكي.',
    descEn: 'A premium luxury design in dark royal tones with bold gold.',
    kind: 'premium_template',
    palette: { primary: '#0B0B0F', secondary: '#1C1A24', accent: '#D4AF37', surface: '#F7F2E7', acceptedFromLogo: false },
  },
  {
    id: 'premium-pearl',
    layout: 'pearl', font: 'rounded', sectionOrder: 'menu-first', cardStyle: 'rounded',
    nameAr: 'اللؤلؤي الفاتح',
    nameEn: 'Pearl light',
    descAr: 'شكل جاهز فاتح ونظيف: هيرو مضغوط، شبكة منتجات خفيفة كثيفة وبطاقات ناعمة. يناسب الصيدليات والمخابز.',
    descEn: 'A premium clean light design for pharmacies, bakeries and sweets.',
    kind: 'premium_template',
    palette: { primary: '#334155', secondary: '#64748B', accent: '#B08D57', surface: '#FFFFFF', acceptedFromLogo: false },
  },
  {
    id: 'premium-oasis',
    layout: 'oasis', font: 'plex', sectionOrder: 'offers-first', cardStyle: 'rounded',
    nameAr: 'الواحة الخضراء',
    nameEn: 'Green oasis',
    descAr: 'شكل جاهز طبيعي: هيرو بقوس أخضر وبطاقات ورقية الانحناء والعروض أولاً. يناسب المقاهي والبقالات.',
    descEn: 'A premium rich green design for cafes, healthy food and groceries.',
    kind: 'premium_template',
    palette: { primary: '#052E22', secondary: '#0B5340', accent: '#D9A441', surface: '#F2F7F0', acceptedFromLogo: false },
  },
  {
    id: 'premium-modern',
    layout: 'modern', font: 'plex', sectionOrder: 'menu-first', cardStyle: 'elevated',
    nameAr: 'الحديث الداكن',
    nameEn: 'Modern dark',
    descAr: 'شكل جاهز عصري: صفحة داكنة، بطاقات بارزة بظل قوي، وتصنيفات جانبية على الشاشات الواسعة.',
    descEn: 'A ready modern shape: dark page, elevated cards, side categories on wide screens.',
    kind: 'premium_template',
    palette: { primary: '#111827', secondary: '#1F2937', accent: '#F59E0B', surface: '#0B1120', acceptedFromLogo: false },
  },
  {
    id: 'custom-design',
    layout: 'classic', font: 'plex', sectionOrder: 'offers-first', cardStyle: 'rounded',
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

export type TemplateRequestStatus = 'pending' | 'approved' | 'rejected' | 'activated' | 'used';

export interface TemplateRequestLike {
  kind: string;
  details: string;
  status: TemplateRequestStatus;
  createdAt?: string;
}

/** Details are stored in the existing serviceRequests.details string
 * (prepared rules), so no rules change is needed for the template id. */
export function templateRequestDetails(template: PaidStoreTemplate, notes?: string): string {
  const cfg = templateDefaultConfig(template);
  const base = `templateId=${template.id}; templateName=${template.nameAr}` +
    (cfg ? `; config=${JSON.stringify({ l: cfg.layout, p: [cfg.palette.primary, cfg.palette.secondary, cfg.palette.accent, cfg.palette.surface], f: cfg.font, o: cfg.sectionOrder, c: cfg.cardStyle })}` : '');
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
    case 'used':
      return 'rejected';
  }
}

export function paidTemplateById(id: string | null): PaidStoreTemplate | null {
  return PAID_STORE_TEMPLATES.find((t) => t.id === id) ?? null;
}

/** Advanced self-customization draft (محمد, 2026-12-26): the org
 * designs it itself with a live preview, but the draft reaches
 * customers only after payment + platform-owner activation. Basic
 * standard-template colors stay free as before. */
export type TemplateFont = 'plex' | 'serif' | 'rounded';
export type TemplateSectionOrder = 'offers-first' | 'featured-first' | 'menu-first';
export type TemplateCardStyle = 'rounded' | 'sharp' | 'elevated';

export interface TemplateCustomConfig {
  layout: TemplateLayout;
  palette: StoreThemePalette;
  font: TemplateFont;
  sectionOrder: TemplateSectionOrder;
  cardStyle: TemplateCardStyle;
}

export const TEMPLATE_FONT_LABELS: Record<TemplateFont, { ar: string; en: string; family: string }> = {
  plex: { ar: 'الخط الأساسي', en: 'Standard font', family: '"IBM Plex Sans Arabic", system-ui, sans-serif' },
  serif: { ar: 'خط كلاسيكي مزخرف', en: 'Classic serif', family: 'Georgia, "Times New Roman", serif' },
  rounded: { ar: 'خط دائري ناعم', en: 'Soft rounded', family: '"Segoe UI", "IBM Plex Sans Arabic", system-ui, sans-serif' },
};

export const TEMPLATE_SECTION_ORDER_LABELS: Record<TemplateSectionOrder, { ar: string; en: string }> = {
  'offers-first': { ar: 'العروض أولاً ثم المميزة ثم القائمة', en: 'Offers, then featured, then menu' },
  'featured-first': { ar: 'المميزة أولاً ثم العروض ثم القائمة', en: 'Featured, then offers, then menu' },
  'menu-first': { ar: 'القائمة أولاً ثم المميزة ثم العروض', en: 'Menu, then featured, then offers' },
};

export const TEMPLATE_CARD_STYLE_LABELS: Record<TemplateCardStyle, { ar: string; en: string }> = {
  rounded: { ar: 'بطاقات دائرية', en: 'Rounded cards' },
  sharp: { ar: 'بطاقات حادة الزوايا', en: 'Sharp cards' },
  elevated: { ar: 'بطاقات بارزة بظل قوي', en: 'Elevated cards' },
};

/** CSS order values for storefront sections under each arrangement. */
export function sectionOrderValues(order: TemplateSectionOrder): {
  banners: number; offers: number; featured: number; menu: number; rest: number;
} {
  switch (order) {
    case 'featured-first':
      return { banners: 1, featured: 2, offers: 3, menu: 4, rest: 5 };
    case 'menu-first':
      return { banners: 1, menu: 2, featured: 3, offers: 4, rest: 5 };
    default:
      return { banners: 1, offers: 2, featured: 3, menu: 4, rest: 5 };
  }
}

export function templateLayoutOf(config: { layout?: string } | null | undefined): TemplateLayout {
  return config && TEMPLATE_LAYOUTS.includes(config.layout as TemplateLayout)
    ? (config.layout as TemplateLayout) : 'classic';
}
/** Ready-made shape defaults of a paid template; customization edits on top. */
export function templateDefaultConfig(template: PaidStoreTemplate): TemplateCustomConfig | null {
  if (!template.palette) return null;
  return { layout: template.layout, palette: template.palette, font: template.font,
    sectionOrder: template.sectionOrder, cardStyle: template.cardStyle };
}

const HEX = /^#[0-9a-fA-F]{6}$/;
export function isValidTemplateCustomConfig(v: unknown): v is TemplateCustomConfig {
  if (!v || typeof v !== 'object') return false;
  const c = v as Record<string, unknown>;
  const p = c.palette as Record<string, unknown> | undefined;
  return Boolean(
    p &&
      HEX.test(String(p.primary)) &&
      HEX.test(String(p.secondary)) &&
      HEX.test(String(p.accent)) &&
      HEX.test(String(p.surface)) &&
      (c.layout === undefined || TEMPLATE_LAYOUTS.includes(c.layout as TemplateLayout)) &&
      ['plex', 'serif', 'rounded'].includes(String(c.font)) &&
      ['offers-first', 'featured-first', 'menu-first'].includes(String(c.sectionOrder)) &&
      ['rounded', 'sharp', 'elevated'].includes(String(c.cardStyle))
  );
}

/** Draft travels inside serviceRequests.details (<=1000 chars). */
export function customTemplateRequestDetails(config: TemplateCustomConfig, notes?: string, baseTemplateId = 'custom-design'): string {
  const compact = {
    l: config.layout,
    p: [config.palette.primary, config.palette.secondary, config.palette.accent, config.palette.surface],
    f: config.font,
    o: config.sectionOrder,
    c: config.cardStyle,
  };
  const base = `templateId=${baseTemplateId}; templateName=تخصيص خاص; config=${JSON.stringify(compact)}`;
  const clean = notes?.trim();
  return (clean ? `${base}; notes=${clean}` : base).slice(0, 1000);
}

export function customConfigFromDetails(details: string): TemplateCustomConfig | null {
  const match = /config=(\{[^;]*\})/.exec(details);
  if (!match) return null;
  try {
    const raw = JSON.parse(match[1]) as { l?: string; p?: string[]; f?: string; o?: string; c?: string };
    if (!Array.isArray(raw.p) || raw.p.length !== 4) return null;
    const config: TemplateCustomConfig = {
      layout: templateLayoutOf({ layout: raw.l }),
      palette: {
        primary: raw.p[0], secondary: raw.p[1], accent: raw.p[2], surface: raw.p[3],
        acceptedFromLogo: false,
      },
      font: raw.f as TemplateFont,
      sectionOrder: raw.o as TemplateSectionOrder,
      cardStyle: raw.c as TemplateCardStyle,
    };
    return isValidTemplateCustomConfig(config) ? config : null;
  } catch {
    return null;
  }
}
