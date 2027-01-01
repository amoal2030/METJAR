import { isSafeImageUrl } from '../utils/imageCompression';

export const METJAR_SITE_URL = 'https://amoal2030.github.io/METJAR/';

/** Platform tab icon («موقعي الإلكتروني» awning mark). */
export const PLATFORM_FAVICON_URL = `${METJAR_SITE_URL}favicon.svg`;

export const PUBLIC_SEO = {
  title: 'موقعي الإلكتروني | منصة متاجر إلكترونية للمطاعم والكافيهات والبقالة في السعودية',
  description:
    'موقعي الإلكتروني منصة متاجر إلكترونية سعودية للمطاعم والكافيهات والبقالة والسوبرماركت والمستشفيات: منتجات وفروع وطلبات وعروض وتقارير، تجربة مجانية 15 يوماً وباقات تبدأ من 99 ريالاً شهرياً.',
  canonical: METJAR_SITE_URL,
  robots: 'index,follow,max-image-preview:large,max-snippet:-1,max-video-preview:-1',
} as const;

export const PRIVATE_SEO = {
  title: 'لوحة موقعي الإلكتروني',
  description: 'لوحة خاصة في موقعي الإلكتروني.',
  canonical: METJAR_SITE_URL,
  robots: 'noindex,nofollow,noarchive',
} as const;

export interface SeoMetadata {
  title: string;
  description: string;
  canonical: string;
  robots: string;
  /** Absolute https share image; crawlers ignore data: URLs. */
  image?: string;
  imageAlt?: string;
}

export const PLATFORM_OG_IMAGE_URL = `${METJAR_SITE_URL}og-image.png`;

const setMeta = (selector: string, attribute: 'name' | 'property', key: string, value: string) => {
  let element = document.head.querySelector<HTMLMetaElement>(selector);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.content = value;
};

/**
 * Dashboards share the landing URL in this SPA, so indexability must
 * follow the rendered surface: public landing/storefronts are indexable,
 * signed-in platform/organization/employee dashboards are noindex.
 */
export function applySeo(metadata: SeoMetadata): void {
  document.title = metadata.title;
  setMeta('meta[name="description"]', 'name', 'description', metadata.description);
  setMeta('meta[name="robots"]', 'name', 'robots', metadata.robots);
  setMeta('meta[property="og:title"]', 'property', 'og:title', metadata.title);
  setMeta('meta[property="og:description"]', 'property', 'og:description', metadata.description);
  setMeta('meta[property="og:url"]', 'property', 'og:url', metadata.canonical);
  const image = metadata.image && /^https:\/\//i.test(metadata.image) ? metadata.image : PLATFORM_OG_IMAGE_URL;
  setMeta('meta[property="og:image"]', 'property', 'og:image', image);
  setMeta('meta[property="og:image:width"]', 'property', 'og:image:width', '1200');
  setMeta('meta[property="og:image:height"]', 'property', 'og:image:height', '630');
  setMeta('meta[property="og:image:alt"]', 'property', 'og:image:alt', metadata.imageAlt ?? metadata.title);
  setMeta('meta[name="twitter:card"]', 'name', 'twitter:card', 'summary_large_image');
  setMeta('meta[name="twitter:image"]', 'name', 'twitter:image', image);
  setMeta('meta[name="twitter:title"]', 'name', 'twitter:title', metadata.title);
  setMeta('meta[name="twitter:description"]', 'name', 'twitter:description', metadata.description);

  let canonical = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonical) {
    canonical = document.createElement('link');
    canonical.rel = 'canonical';
    document.head.appendChild(canonical);
  }
  canonical.href = metadata.canonical;
}

/**
 * Tab icon for the current surface. A customer storefront shows the
 * organization's own logo in the browser tab (محمد 2026-12-29: «في
 * متجر العميل يكون شعار التبويب شعار المؤسسة نفسها»), falling back
 * to the platform mark when the store has no saved logo or the saved
 * value is not a safe image. Landing/dashboards pass null to restore
 * the platform mark so a store logo never leaks onto them.
 */
export function resolveFaviconHref(logoUrl?: string | null): string {
  return logoUrl && isSafeImageUrl(logoUrl) ? logoUrl : PLATFORM_FAVICON_URL;
}

export function faviconTypeFor(href: string): string | undefined {
  const data = href.match(/^data:(image\/[a-z0-9.+-]+)[;,]/i);
  if (data) return data[1].toLowerCase();
  const ext = href.split(/[?#]/)[0].match(/\.(svg|png|jpe?g|webp|ico)$/i)?.[1].toLowerCase();
  if (!ext) return undefined;
  return ext === 'svg'
    ? 'image/svg+xml'
    : ext === 'jpg' || ext === 'jpeg'
      ? 'image/jpeg'
      : ext === 'ico'
        ? 'image/x-icon'
        : `image/${ext}`;
}

export function applyFavicon(logoUrl?: string | null): void {
  const href = resolveFaviconHref(logoUrl);
  // Replace the link element instead of mutating href in place:
  // Chrome does not always repaint the tab icon for an in-place
  // href change, a fresh element does.
  document.head
    .querySelectorAll('link[rel~="icon"]')
    .forEach((element) => element.remove());
  const link = document.createElement('link');
  link.rel = 'icon';
  link.href = href;
  const type = faviconTypeFor(href);
  if (type) link.type = type;
  document.head.appendChild(link);
}

export interface StoreShareInfo {
  name?: string | null;
  description?: string | null;
  /** Organization logo; only an https URL can be a share image. */
  logoUrl?: string | null;
}

/**
 * Per-store share preview (محمد 2027-01-01, from the ملاحظات videos):
 * the store's own name/description/logo in og:/twitter: tags instead
 * of the platform's. Honest limit: WhatsApp/Google crawlers do not
 * run JavaScript, so on GitHub Pages they still read the static
 * platform tags in index.html; these tags serve browsers, in-app
 * webviews and JS-rendering crawlers, and become the crawler truth
 * the day a server/domain renders store pages. A data: logo can
 * never be og:image, so it falls back to the platform 1200x630 card.
 */
export function storefrontSeo(slug: string, store?: StoreShareInfo | null): SeoMetadata {
  const canonical = `${METJAR_SITE_URL}store/${encodeURIComponent(slug)}`;
  const name = store?.name?.trim();
  const desc = store?.description?.trim();
  const logo = store?.logoUrl?.trim();
  return {
    title: name ? `${name} | اطلب أونلاين` : 'متجر إلكتروني على موقعي الإلكتروني',
    description: desc
      ? desc.slice(0, 200)
      : name
        ? `تصفح منيو ${name} واطلب توصيلاً أو استلاماً أو من سيارتك عبر موقعي الإلكتروني.`
        : 'تصفح منتجات هذا المتجر واطلب عبر موقعي الإلكتروني.',
    canonical,
    robots: 'index,follow,max-image-preview:large',
    image: logo && /^https:\/\//i.test(logo) ? logo : PLATFORM_OG_IMAGE_URL,
    imageAlt: name ? `شعار ${name}` : 'موقعي الإلكتروني',
  };
}
