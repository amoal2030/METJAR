export const METJAR_SITE_URL = 'https://amoal2030.github.io/METJAR/';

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

export function storefrontSeo(slug: string): SeoMetadata {
  const canonical = `${METJAR_SITE_URL}store/${encodeURIComponent(slug)}`;
  return {
    title: 'متجر إلكتروني على موقعي الإلكتروني',
    description: 'تصفح منتجات هذا المتجر واطلب عبر موقعي الإلكتروني.',
    canonical,
    robots: 'index,follow,max-image-preview:large',
  };
}
