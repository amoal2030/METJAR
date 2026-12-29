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
}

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

export function storefrontSeo(slug: string): SeoMetadata {
  const canonical = `${METJAR_SITE_URL}store/${encodeURIComponent(slug)}`;
  return {
    title: 'متجر إلكتروني على موقعي الإلكتروني',
    description: 'تصفح منتجات هذا المتجر واطلب عبر موقعي الإلكتروني.',
    canonical,
    robots: 'index,follow,max-image-preview:large',
  };
}
