import type { StoreThemePalette } from '../types/metjar';

/**
 * Template gallery (محمد, 2026-12-26): the organization picks the
 * template that suits it in «بيانات متجرك وشكله». The standard
 * template is free and applies immediately. A paid template is only
 * a request: it never reaches the customer storefront until payment
 * is confirmed and the موقعي الإلكتروني platform owner activates it from the
 * platform dashboard (serviceRequests: pending → approved →
 * activated; activation is what applies the palette to the store).
 * No price was set by محمد, so none is invented.
 */

export type TemplateLayout = 'classic' | 'royal' | 'pearl' | 'oasis' | 'modern' | 'glass' | 'bento' | 'swiss' | 'clay' | 'orbit';
export const TEMPLATE_LAYOUTS: TemplateLayout[] = ['classic','royal','pearl','oasis','modern','glass','bento','swiss','clay','orbit'];
export const TEMPLATE_LAYOUT_LABELS: Record<TemplateLayout,{ar:string;en:string;shapeAr:string}> = {
  classic:{ar:'العادي الكلاسيكي',en:'Classic standard',shapeAr:'ترويسة بيضاء وهيرو داكن وبطاقات كلاسيكية'},
  royal:{ar:'الملكي الفاخر',en:'Royal luxury',shapeAr:'ترويسة داكنة وهيرو متمركز بإطار ذهبي مزدوج وبطاقات عريضة'},
  pearl:{ar:'اللؤلؤي النظيف',en:'Pearl clean',shapeAr:'هيرو فاتح مضغوط وشبكة منتجات خفيفة كثيفة وبطاقات ناعمة'},
  oasis:{ar:'الواحة الطبيعية',en:'Oasis natural',shapeAr:'هيرو بقوس طبيعي وبطاقات ورقية الانحناء وعروض أولاً'},
  modern:{ar:'الحديث الداكن',en:'Modern dark',shapeAr:'صفحة داكنة وبطاقات بارزة وتصنيفات جانبية على الشاشات الواسعة'},
  glass:{ar:'الزجاجي Glassmorphism',en:'Glassmorphism',shapeAr:'بطاقات زجاجية شفافة فوق صورة بطلة كبيرة'},
  bento:{ar:'بينتو Bento Grid',en:'Bento grid',shapeAr:'شبكة صناديق بأحجام مختلفة وصورة بطلة عريضة'},
  swiss:{ar:'السويسري Swiss',en:'Swiss',shapeAr:'شبكة صارمة وخط كبير ومساحات بيضاء واسعة'},
  clay:{ar:'الطيني Claymorphism',en:'Claymorphism',shapeAr:'بطاقات منتفخة ناعمة بظلال داخلية وألوان دافئة'},
  orbit:{ar:'المنيو الدوّار',en:'Orbit menu',shapeAr:'أطباق مميزة تلف مع التمرير وصورة بطلة كبيرة'},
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
    descAr: 'فاخر، أسود وذهبي.',
    descEn: 'A premium luxury design in dark royal tones with bold gold.',
    kind: 'premium_template',
    palette: { primary: '#0B0B0F', secondary: '#1C1A24', accent: '#D4AF37', surface: '#F7F2E7', acceptedFromLogo: false },
  },
  {
    id: 'premium-pearl',
    layout: 'pearl', font: 'rounded', sectionOrder: 'featured-first', cardStyle: 'rounded',
    nameAr: 'اللؤلؤي الفاتح',
    nameEn: 'Pearl light',
    descAr: 'فاتح ونظيف.',
    descEn: 'A premium clean light design for pharmacies, bakeries and sweets.',
    kind: 'premium_template',
    palette: { primary: '#334155', secondary: '#64748B', accent: '#B08D57', surface: '#FFFFFF', acceptedFromLogo: false },
  },
  {
    id: 'premium-oasis',
    layout: 'oasis', font: 'plex', sectionOrder: 'offers-first', cardStyle: 'rounded',
    nameAr: 'الواحة الخضراء',
    nameEn: 'Green oasis',
    descAr: 'أخضر طبيعي.',
    descEn: 'A premium rich green design for cafes, healthy food and groceries.',
    kind: 'premium_template',
    palette: { primary: '#052E22', secondary: '#0B5340', accent: '#D9A441', surface: '#F2F7F0', acceptedFromLogo: false },
  },
  {
    id: 'premium-modern',
    layout: 'modern', font: 'plex', sectionOrder: 'featured-first', cardStyle: 'elevated',
    nameAr: 'الحديث الداكن',
    nameEn: 'Modern dark',
    descAr: 'عصري داكن.',
    descEn: 'A ready modern shape: dark page, elevated cards, side categories on wide screens.',
    kind: 'premium_template',
    palette: { primary: '#111827', secondary: '#1F2937', accent: '#F59E0B', surface: '#0B1120', acceptedFromLogo: false },
  },
  {
    id: 'premium-glass', layout: 'glass', font: 'rounded', sectionOrder: 'featured-first', cardStyle: 'rounded',
    nameAr: 'الزجاجي', nameEn: 'Glassmorphism', descAr: 'زجاجي شفاف فوق صورة بطلة.',
    descEn: 'Frosted glass cards over a hero image.', kind: 'premium_template',
    palette: { primary: '#123332', secondary: '#1E4D4A', accent: '#E8B84B', surface: '#EDF4F2', acceptedFromLogo: false },
  },
  {
    id: 'premium-bento', layout: 'bento', font: 'plex', sectionOrder: 'featured-first', cardStyle: 'elevated',
    nameAr: 'بينتو', nameEn: 'Bento grid', descAr: 'صناديق بأحجام مختلفة.',
    descEn: 'Bento boxes of varied sizes with a wide hero.', kind: 'premium_template',
    palette: { primary: '#1F2937', secondary: '#374151', accent: '#F97316', surface: '#FFF7ED', acceptedFromLogo: false },
  },
  {
    id: 'premium-swiss', layout: 'swiss', font: 'plex', sectionOrder: 'featured-first', cardStyle: 'sharp',
    nameAr: 'السويسري', nameEn: 'Swiss', descAr: 'شبكة صارمة وخط كبير.',
    descEn: 'Strict grid, big type, generous white space.', kind: 'premium_template',
    palette: { primary: '#111111', secondary: '#333333', accent: '#E30613', surface: '#FFFFFF', acceptedFromLogo: false },
  },
  {
    id: 'premium-clay', layout: 'clay', font: 'rounded', sectionOrder: 'offers-first', cardStyle: 'rounded',
    nameAr: 'الطيني', nameEn: 'Claymorphism', descAr: 'بطاقات منتفخة ناعمة.',
    descEn: 'Soft puffy clay cards with inner shadows.', kind: 'premium_template',
    palette: { primary: '#5B3A29', secondary: '#7C4A2D', accent: '#E88CA0', surface: '#FFF3E8', acceptedFromLogo: false },
  },
  {
    id: 'premium-orbit', layout: 'orbit', font: 'rounded', sectionOrder: 'featured-first', cardStyle: 'elevated',
    nameAr: 'المنيو الدوّار', nameEn: 'Orbit menu', descAr: 'أطباق تلف مع التمرير.',
    descEn: 'Featured dishes orbit past as you scroll.', kind: 'premium_template',
    palette: { primary: '#171512', secondary: '#24211C', accent: '#C9A227', surface: '#FAF7F0', acceptedFromLogo: false },
  },
  {
    id: 'custom-design',
    layout: 'classic', font: 'plex', sectionOrder: 'offers-first', cardStyle: 'rounded',
    nameAr: 'تخصيص خاص بهوية متجرك',
    nameEn: 'Custom design for your brand',
    descAr: 'على هوية متجرك.',
    descEn: 'A design built around your store identity, agreed with the owner.',
    kind: 'custom_template',
    palette: null,
  },
];

export const TEMPLATE_PRICE_LABEL_AR = 'السعر يُتفق عليه واتساب';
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
  available: { ar: 'اختره ثم اطلب', en: 'Pick it, then request' },
  awaiting_payment: { ar: 'بانتظار الدفع', en: 'Awaiting payment' },
  awaiting_activation: { ar: 'بانتظار تفعيل صاحب المنصة', en: 'Awaiting platform owner activation' },
  active: { ar: 'يعمل الآن', en: 'Live now' },
  rejected: { ar: 'لم يُقبل — اطلب من جديد', en: 'Not accepted — request again' },
};

/**
 * Latest request for this template decides its state. A paid template
 * counts as active only after owner activation, never on selection.
 */
export function templateStateFor(
  requests: TemplateRequestLike[],
  templateId: string,
  liveTemplateId?: string | null
): TemplateState {
  // Truth is what customers actually see (store.templateConfig),
  // never an old request: exactly one template can be live.
  if (liveTemplateId !== undefined) {
    if (liveTemplateId === templateId) return 'active';
  } else {
    const activated = requests
      .filter((r) => (r.kind === 'premium_template' || r.kind === 'custom_template') && r.status === 'activated')
      .sort((a, b) => String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
    if (activated[0] && templateIdFromDetails(activated[0].details) === templateId) return 'active';
  }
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
      // Activated once but no longer what customers see.
      return 'available';
    case 'rejected':
    case 'used':
      return 'rejected';
  }
}

/** Which paid template customers actually see, from the activated
 * config on the store; null = the free standard look is live. */
export function liveTemplateIdFromConfig(
  config: { layout?: string; palette?: StoreThemePalette } | null | undefined
): string | null {
  if (!config) return null;
  const layout = templateLayoutOf(config);
  if (layout === 'classic') return 'custom-design';
  return PAID_STORE_TEMPLATES.find((t) => t.layout === layout)?.id ?? null;
}

/** Honest save message: a paid pick is only a request until payment
 * and owner activation; the store keeps its current look. */
export function templateSaveMessageAr(look: string, state: TemplateState | null): string {
  if (look === 'standard') return 'تم الحفظ، ويراه عميلك الآن.';
  if (state === 'active') return 'تم الحفظ. هذا القالب مفعّل ويعمل الآن في متجرك.';
  if (state === 'awaiting_activation')
    return 'سُجّل طلبك وهو بانتظار تفعيل صاحب المنصة. متجرك يبقى بالشكل الحالي حتى التفعيل.';
  return 'سُجّل طلبك: بانتظار الدفع. متجرك يبقى بالشكل الحالي حتى الدفع وتفعيل صاحب المنصة. أكمل الدفع واتساب.';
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
  /** Full shape editor (محمد 2026-12-26): the org picks shapes,
   * edits and adds sections itself — not colors only. */
  design?: StoreDesign;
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

/**
 * Featured above the menu (محمد 2026-12-26 video: modern-dark put
 * «الوجبات المميزة» under the menu). Ready-made templates used to
 * default to menu-first, so an untouched ready template activated
 * with that old default is shown featured-first. Menu-first is
 * honoured only when the organization explicitly customized the
 * config (its palette differs from every ready-made default).
 */
export function effectiveSectionOrder(
  config: { sectionOrder?: string; palette?: StoreThemePalette } | null | undefined
): TemplateSectionOrder {
  const order = config?.sectionOrder;
  if (order !== 'menu-first') {
    return order === 'featured-first' ? 'featured-first' : 'offers-first';
  }
  const untouchedReady = config?.palette
    ? PAID_STORE_TEMPLATES.some(
        (t) => t.palette && samePaletteColors(t.palette, config.palette as StoreThemePalette)
      )
    : false;
  return untouchedReady ? 'featured-first' : 'menu-first';
}

const samePaletteColors = (a: StoreThemePalette, b: StoreThemePalette) =>
  a.primary.toLowerCase() === b.primary.toLowerCase() &&
  a.secondary.toLowerCase() === b.secondary.toLowerCase() &&
  a.accent.toLowerCase() === b.accent.toLowerCase() &&
  a.surface.toLowerCase() === b.surface.toLowerCase();

/**
 * Shape of the OWNER-ACTIVATED config (محمد 2026-12-26: preview showed
 * the oasis arch, the store only turned green). Older activations
 * saved palette/font/order/card with no layout, and the published
 * rules do not yet allow templateConfig.layout, so derive the shape
 * from fields already saved inside templateConfig — which only the
 * platform owner can change, never the org manager:
 * 1. explicit layout (once its rules are published),
 * 2. templateLayout marker inside templateConfig.palette,
 * 3. exact palette of a ready-made paid template (older activation).
 * Anything else is the free classic shape.
 */
export function templateLayoutOf(
  config: { layout?: string; palette?: StoreThemePalette } | null | undefined
): TemplateLayout {
  if (!config) return 'classic';
  if (TEMPLATE_LAYOUTS.includes(config.layout as TemplateLayout)) {
    return config.layout as TemplateLayout;
  }
  const marker = config.palette?.templateLayout;
  if (marker && TEMPLATE_LAYOUTS.includes(marker)) return marker;
  if (config.palette) {
    const match = PAID_STORE_TEMPLATES.find(
      (t) => t.palette && samePaletteColors(t.palette, config.palette as StoreThemePalette)
    );
    if (match) return match.layout;
  }
  return 'classic';
}

/**
 * Rules-compatible activated config: published rules allow
 * templateConfig {palette,font,sectionOrder,cardStyle} and palette
 * as a map, but not yet templateConfig.layout. Carry the shape as
 * palette.templateLayout so activation succeeds today and the
 * storefront renders the same shape as the preview.
 */
export function activatedTemplateConfigForRules(
  config: TemplateCustomConfig
): Omit<TemplateCustomConfig, 'layout' | 'design'> {
  const { layout, palette, design, ...rest } = config;
  return {
    ...rest,
    palette: {
      ...palette,
      templateLayout: layout,
      ...(design ? { designJson: encodeDesign(design, layout, config.sectionOrder) } : {}),
    },
  };
}
/** Ready-made shape defaults of a paid template; customization edits on top. */
export function templateDefaultConfig(template: PaidStoreTemplate): TemplateCustomConfig | null {
  if (!template.palette) return null;
  return { layout: template.layout, palette: template.palette, font: template.font,
    sectionOrder: template.sectionOrder, cardStyle: template.cardStyle,
    design: defaultDesignForLayout(template.layout, template.sectionOrder) };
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
      (p.templateLayout === undefined || TEMPLATE_LAYOUTS.includes(p.templateLayout as TemplateLayout)) &&
      ['plex', 'serif', 'rounded'].includes(String(c.font)) &&
      ['offers-first', 'featured-first', 'menu-first'].includes(String(c.sectionOrder)) &&
      ['rounded', 'sharp', 'elevated'].includes(String(c.cardStyle)) &&
      (c.design === undefined || Boolean(normalizeDesign(c.design as Partial<StoreDesign>)))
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
    ...(config.design ? { d: encodeDesign(config.design, config.layout, config.sectionOrder) } : {}),
  };
  const encoded = btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(compact))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  const base = `templateId=${baseTemplateId}; templateName=تخصيص خاص; config64=${encoded}`;
  const clean = notes?.trim();
  const details = clean ? `${base}; notes=${clean}` : base;
  if (details.length > 1000) throw new Error('تصميمك طويل جداً للإرسال؛ اختصر النصوص أو رابط الصورة ثم أعد المحاولة.');
  return details;
}

export function customConfigFromDetails(details: string): TemplateCustomConfig | null {
  const encoded = /config64=([A-Za-z0-9_-]+)/.exec(details)?.[1];
  const legacy = /config=(\{.*\})(?:; notes=|$)/s.exec(details)?.[1];
  if (!encoded && !legacy) return null;
  try {
    const json = encoded
      ? new TextDecoder().decode(Uint8Array.from(atob(encoded.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0)))
      : legacy as string;
    const raw = JSON.parse(json) as { l?: string; p?: string[]; f?: string; o?: string; c?: string; d?: string };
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
      ...(raw.d ? { design: decodeDesign(raw.d, templateLayoutOf({ layout: raw.l })) } : {}),
    };
    return isValidTemplateCustomConfig(config) ? config : null;
  } catch {
    return null;
  }
}

/**
 * Full shape editor (محمد 2026-12-26 «يختار الأشكال ويعدل ويضيف»):
 * header/hero/card/button/image shapes, font size, spacing, logo
 * position, hero texts, and add/hide/reorder sections including an
 * org-added banner and a free-text section. The design travels
 * compactly inside palette.designJson — palette is a map in the
 * published rules, so no new rules are needed. Paid designs sit in
 * owner-only templateConfig; the free standard design sits in the
 * store palette and applies on save. A manager can never write
 * templateConfig, so a paid design cannot self-activate.
 */
export type HeaderStyle = 'light' | 'dark' | 'accent' | 'minimal';
export type HeroStyle = 'classic' | 'arch' | 'frame' | 'compact' | 'dark' | 'none';
export type ProductCardShape = 'wide' | 'grid' | 'list';
export type ButtonStyle = 'round' | 'sharp' | 'pill';
export type ImageStyle = 'round' | 'sharp' | 'arch' | 'circle';
export type FontSizeChoice = 'small' | 'normal' | 'large';
export type SpacingChoice = 'tight' | 'normal' | 'roomy';
export type LogoPosition = 'start' | 'center' | 'end';
export type DesignSectionId =
  | 'banners' | 'offers' | 'featured' | 'menu' | 'banner' | 'text' | 'about' | 'contact';

export interface DesignSection { id: DesignSectionId; visible: boolean }

export interface StoreDesign {
  headerStyle: HeaderStyle;
  heroStyle: HeroStyle;
  productCard: ProductCardShape;
  buttonStyle: ButtonStyle;
  imageStyle: ImageStyle;
  fontSize: FontSizeChoice;
  spacing: SpacingChoice;
  logoPosition: LogoPosition;
  heroTitle: string;
  heroButtonText: string;
  sections: DesignSection[];
  bannerTitle: string;
  bannerText: string;
  bannerImageUrl: string;
  textTitle: string;
  textBody: string;
}

export const DESIGN_SECTION_LABELS: Record<DesignSectionId, { ar: string; en: string }> = {
  banners: { ar: 'الإعلانات', en: 'Announcements' },
  offers: { ar: 'العروض', en: 'Offers' },
  featured: { ar: 'الوجبات المميزة', en: 'Featured' },
  menu: { ar: 'المنيو', en: 'Menu' },
  banner: { ar: 'بانر أضيفه أنا', en: 'My banner' },
  text: { ar: 'قسم نص حر', en: 'Free text section' },
  about: { ar: 'من نحن', en: 'About us' },
  contact: { ar: 'تواصل معنا', en: 'Contact us' },
};

export const HEADER_STYLE_LABELS: Record<HeaderStyle, { ar: string; en: string }> = {
  light: { ar: 'ترويسة فاتحة', en: 'Light header' },
  dark: { ar: 'ترويسة داكنة', en: 'Dark header' },
  accent: { ar: 'ترويسة بلون الأزرار', en: 'Accent header' },
  minimal: { ar: 'ترويسة بسيطة بلا خلفية', en: 'Minimal header' },
};
export const HERO_STYLE_LABELS: Record<HeroStyle, { ar: string; en: string }> = {
  classic: { ar: 'واجهة عادية', en: 'Classic hero' },
  arch: { ar: 'واجهة بقوس', en: 'Arch hero' },
  frame: { ar: 'واجهة بإطار فاخر', en: 'Framed hero' },
  compact: { ar: 'واجهة صغيرة', en: 'Compact hero' },
  dark: { ar: 'واجهة داكنة', en: 'Dark hero' },
  none: { ar: 'بلا واجهة كبيرة', en: 'No big hero' },
};
export const PRODUCT_CARD_LABELS: Record<ProductCardShape, { ar: string; en: string }> = {
  wide: { ar: 'بطاقة عريضة', en: 'Wide card' },
  grid: { ar: 'بطاقة شبكة', en: 'Grid card' },
  list: { ar: 'قائمة سطرية', en: 'List rows' },
};
export const BUTTON_STYLE_LABELS: Record<ButtonStyle, { ar: string; en: string }> = {
  round: { ar: 'أزرار دائرية', en: 'Rounded buttons' },
  sharp: { ar: 'أزرار حادة', en: 'Sharp buttons' },
  pill: { ar: 'أزرار كبسولة', en: 'Pill buttons' },
};
export const IMAGE_STYLE_LABELS: Record<ImageStyle, { ar: string; en: string }> = {
  round: { ar: 'صورة دائرية الزوايا', en: 'Rounded image' },
  sharp: { ar: 'صورة حادة', en: 'Sharp image' },
  arch: { ar: 'صورة بقوس', en: 'Arch image' },
  circle: { ar: 'صورة دائرية', en: 'Circle image' },
};

const SECTION_IDS: DesignSectionId[] = ['banners', 'offers', 'featured', 'menu', 'banner', 'text', 'about', 'contact'];

export function defaultDesignSections(order: TemplateSectionOrder = 'offers-first'): DesignSection[] {
  const head: DesignSectionId[] =
    order === 'featured-first' ? ['banners', 'featured', 'offers', 'menu']
    : order === 'menu-first' ? ['banners', 'menu', 'featured', 'offers']
    : ['banners', 'offers', 'featured', 'menu'];
  const all: DesignSectionId[] = [...head, 'banner', 'text', 'about', 'contact'];
  return all.map((id) => ({
    id, visible: id !== 'banner' && id !== 'text',
  }));
}

export function defaultDesignForLayout(
  layout: TemplateLayout,
  order: TemplateSectionOrder = 'offers-first'
): StoreDesign {
  const base: StoreDesign = {
    headerStyle: 'light', heroStyle: 'classic', productCard: 'grid',
    buttonStyle: 'round', imageStyle: 'round', fontSize: 'normal',
    spacing: 'normal', logoPosition: 'start', heroTitle: '', heroButtonText: '',
    sections: defaultDesignSections(order),
    bannerTitle: '', bannerText: '', bannerImageUrl: '', textTitle: '', textBody: '',
  };
  switch (layout) {
    case 'royal': return { ...base, headerStyle: 'dark', heroStyle: 'frame', productCard: 'wide', buttonStyle: 'pill' };
    case 'pearl': return { ...base, heroStyle: 'compact', spacing: 'tight' };
    case 'oasis': return { ...base, headerStyle: 'dark', heroStyle: 'arch', imageStyle: 'arch' };
    case 'modern': return { ...base, headerStyle: 'dark', heroStyle: 'dark', buttonStyle: 'sharp', imageStyle: 'sharp' };
    default: return base;
  }
}

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;
const cleanText = (v: unknown, max: number) => String(v ?? '').slice(0, max);

export function normalizeDesign(
  raw: Partial<StoreDesign> | null | undefined,
  layout: TemplateLayout = 'classic',
  order: TemplateSectionOrder = 'offers-first'
): StoreDesign {
  const d = defaultDesignForLayout(layout, order);
  if (!raw || typeof raw !== 'object') return d;
  const seen = new Set<DesignSectionId>();
  const sections: DesignSection[] = [];
  if (Array.isArray(raw.sections)) {
    for (const item of raw.sections) {
      const id = (item as DesignSection)?.id;
      if (SECTION_IDS.includes(id) && !seen.has(id)) {
        seen.add(id);
        sections.push({ id, visible: (item as DesignSection).visible !== false });
      }
    }
  }
  for (const fallback of d.sections) {
    if (!seen.has(fallback.id)) sections.push(fallback);
  }
  return {
    headerStyle: pick(raw.headerStyle, ['light', 'dark', 'accent', 'minimal'], d.headerStyle),
    heroStyle: pick(raw.heroStyle, ['classic', 'arch', 'frame', 'compact', 'dark', 'none'], d.heroStyle),
    productCard: pick(raw.productCard, ['wide', 'grid', 'list'], d.productCard),
    buttonStyle: pick(raw.buttonStyle, ['round', 'sharp', 'pill'], d.buttonStyle),
    imageStyle: pick(raw.imageStyle, ['round', 'sharp', 'arch', 'circle'], d.imageStyle),
    fontSize: pick(raw.fontSize, ['small', 'normal', 'large'], d.fontSize),
    spacing: pick(raw.spacing, ['tight', 'normal', 'roomy'], d.spacing),
    logoPosition: pick(raw.logoPosition, ['start', 'center', 'end'], d.logoPosition),
    heroTitle: cleanText(raw.heroTitle, 80),
    heroButtonText: cleanText(raw.heroButtonText, 30),
    sections,
    bannerTitle: cleanText(raw.bannerTitle, 80),
    bannerText: cleanText(raw.bannerText, 160),
    bannerImageUrl: /^https?:\/\//.test(String(raw.bannerImageUrl ?? ''))
      ? cleanText(raw.bannerImageUrl, 300) : '',
    textTitle: cleanText(raw.textTitle, 80),
    textBody: cleanText(raw.textBody, 300),
  };
}

/** Compact codec: only non-defaults, short keys — fits the 1000-char
 * serviceRequests.details limit and palette.designJson. */
export function encodeDesign(design: StoreDesign, layout: TemplateLayout = 'classic', order: TemplateSectionOrder = 'offers-first'): string {
  const d = normalizeDesign(design, layout, order);
  const def = defaultDesignForLayout(layout, order);
  const out: Record<string, unknown> = {};
  const put = (k: string, v: unknown, dv: unknown) => { if (v !== dv) out[k] = v; };
  put('h', d.headerStyle, def.headerStyle);
  put('e', d.heroStyle, def.heroStyle);
  put('c', d.productCard, def.productCard);
  put('b', d.buttonStyle, def.buttonStyle);
  put('i', d.imageStyle, def.imageStyle);
  put('f', d.fontSize, def.fontSize);
  put('s', d.spacing, def.spacing);
  put('l', d.logoPosition, def.logoPosition);
  if (d.heroTitle) out.t = d.heroTitle;
  if (d.heroButtonText) out.u = d.heroButtonText;
  const secCode = d.sections.map((x) => `${x.id[0]}${x.id === 'banners' ? 'n' : x.id === 'banner' ? 'r' : ''}${x.visible ? '' : '!'}`).join(',');
  const defCode = def.sections.map((x) => `${x.id[0]}${x.id === 'banners' ? 'n' : x.id === 'banner' ? 'r' : ''}${x.visible ? '' : '!'}`).join(',');
  out.o = secCode; // always: order context may differ on decode
  if (d.bannerTitle) out.bt = d.bannerTitle;
  if (d.bannerText) out.bx = d.bannerText;
  if (d.bannerImageUrl) out.bi = d.bannerImageUrl;
  if (d.textTitle) out.tt = d.textTitle;
  if (d.textBody) out.tb = d.textBody;
  return JSON.stringify(out);
}

const SECTION_CODES: Record<string, DesignSectionId> = {
  bn: 'banners', o: 'offers', f: 'featured', m: 'menu',
  br: 'banner', t: 'text', a: 'about', c: 'contact',
};

export function decodeDesign(
  encoded: string | null | undefined,
  layout: TemplateLayout = 'classic',
  order: TemplateSectionOrder = 'offers-first'
): StoreDesign {
  const def = defaultDesignForLayout(layout, order);
  if (!encoded) return def;
  try {
    const raw = JSON.parse(encoded) as Record<string, unknown>;
    const sections = typeof raw.o === 'string'
      ? raw.o.split(',').map((code) => {
          const visible = !code.endsWith('!');
          const id = SECTION_CODES[visible ? code : code.slice(0, -1)];
          return id ? { id, visible } : null;
        }).filter(Boolean) as DesignSection[]
      : undefined;
    return normalizeDesign({
      headerStyle: raw.h as HeaderStyle, heroStyle: raw.e as HeroStyle,
      productCard: raw.c as ProductCardShape, buttonStyle: raw.b as ButtonStyle,
      imageStyle: raw.i as ImageStyle, fontSize: raw.f as FontSizeChoice,
      spacing: raw.s as SpacingChoice, logoPosition: raw.l as LogoPosition,
      heroTitle: raw.t as string, heroButtonText: raw.u as string,
      ...(sections ? { sections } : {}),
      bannerTitle: raw.bt as string, bannerText: raw.bx as string,
      bannerImageUrl: raw.bi as string, textTitle: raw.tt as string,
      textBody: raw.tb as string,
    }, layout, order);
  } catch {
    return def;
  }
}

/** Design customers actually see: owner-activated templateConfig
 * first (paid), else the free standard design in the store palette. */
export function effectiveDesign(
  config: { layout?: string; sectionOrder?: string; palette?: StoreThemePalette; design?: StoreDesign } | null | undefined,
  storePalette?: StoreThemePalette | null
): StoreDesign {
  if (config) {
    const layout = templateLayoutOf(config);
    if (config.design) return normalizeDesign(config.design, layout);
    return decodeDesign(config.palette?.designJson, layout,
      effectiveSectionOrder(config as { sectionOrder?: string; palette?: StoreThemePalette }));
  }
  return decodeDesign(storePalette?.designJson, 'classic');
}

export function designSectionOrder(design: StoreDesign): Record<DesignSectionId, number> {
  const out = {} as Record<DesignSectionId, number>;
  design.sections.forEach((section, index) => { out[section.id] = index + 1; });
  return out;
}

export function designSectionVisible(design: StoreDesign, id: DesignSectionId): boolean {
  return design.sections.find((s) => s.id === id)?.visible !== false;
}
