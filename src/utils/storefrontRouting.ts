/**
 * Single source of truth for storefront URLs.
 *
 * موقعي الإلكتروني is deployed to GitHub Pages under a subpath (VITE_BASE_PATH=/METJAR/),
 * so every generated or parsed storefront path must include Vite's base.
 * Generating a root-relative `/store/<slug>` escapes the project site and
 * lands on GitHub Pages' "Site not found", and parsing only `/store/<slug>`
 * makes a direct load of `/METJAR/store/<slug>` fall back to the homepage.
 * The deploy workflow copies dist/index.html to dist/404.html, so a direct
 * load or reload of a storefront path serves the SPA, which then resolves
 * the slug through extractStoreSlugFromPath below.
 */

export function normalizeBasePath(basePath: string = import.meta.env?.BASE_URL ?? '/'): string {
  if (!basePath || basePath === '.' || basePath === './') {
    return '/';
  }

  let path = basePath;
  // Vite also allows an absolute URL as base; routing only needs its path.
  if (/^[a-z][a-z\d+.-]*:\/\//i.test(path)) {
    try {
      path = new URL(path).pathname;
    } catch {
      return '/';
    }
  }

  path = path.replace(/\/{2,}/g, '/');
  if (!path.startsWith('/')) {
    path = `/${path}`;
  }
  if (!path.endsWith('/')) {
    path = `${path}/`;
  }
  return path;
}

/** Path of the app home under the deployed base, e.g. `/METJAR/`. */
export function appHomePath(basePath?: string): string {
  return normalizeBasePath(basePath);
}

/** Shareable storefront path, e.g. `/METJAR/store/borost`. */
export function storefrontPath(slug: string, basePath?: string): string {
  return `${normalizeBasePath(basePath)}store/${encodeURIComponent(slug)}`;
}

/** Absolute shareable storefront URL for display/copying. */
export function storefrontUrl(slug: string, origin: string, basePath?: string): string {
  return `${origin.replace(/\/+$/, '')}${storefrontPath(slug, basePath)}`;
}

/**
 * Resolve the store slug from a loaded pathname.
 * Accepts the canonical base-prefixed path (`/METJAR/store/borost`) and the
 * legacy root path (`/store/borost`) so old in-app links keep working where
 * the SPA is served. Returns null for any other path.
 */
export function extractStoreSlugFromPath(pathname: string, basePath?: string): string | null {
  if (!pathname) {
    return null;
  }
  const base = normalizeBasePath(basePath);
  let rest = pathname.startsWith('/') ? pathname : `/${pathname}`;

  if (base !== '/' && rest.startsWith(base)) {
    rest = `/${rest.slice(base.length)}`;
  }

  const match = rest.match(/^\/store\/([^/]+)(?:\/(?:(?:department|doctor|article)\/[^/]+|help))?\/?$/);
  if (!match) {
    return null;
  }

  try {
    const slug = decodeURIComponent(match[1]);
    return slug && !slug.includes('/') ? slug : null;
  } catch {
    return null;
  }
}

export type StoreSubRoute = { kind: 'department' | 'doctor' | 'article'; key: string };
export function storefrontSubPath(slug: string, kind: StoreSubRoute['kind'], key: string, basePath?: string): string {
  return `${storefrontPath(slug, basePath)}/${kind}/${encodeURIComponent(key)}`;
}
export function extractStoreSubRoute(pathname: string, basePath?: string): StoreSubRoute | null {
  const base = normalizeBasePath(basePath);
  let rest = pathname.startsWith('/') ? pathname : `/${pathname}`;
  if (base !== '/' && rest.startsWith(base)) rest = `/${rest.slice(base.length)}`;
  const m = rest.match(/^\/store\/[^/]+\/(department|doctor|article)\/([^/]+)\/?$/);
  if (!m) return null;
  try { return { kind: m[1] as StoreSubRoute['kind'], key: decodeURIComponent(m[2]) }; } catch { return null; }
}

/** Standalone help page for a store: /METJAR/store/<slug>/help */
export function storefrontHelpPath(slug: string, basePath?: string): string {
  return `${storefrontPath(slug, basePath)}/help`;
}
export function isStorefrontHelpPath(pathname: string, basePath?: string): boolean {
  if (!pathname) return false;
  const base = normalizeBasePath(basePath);
  let rest = pathname.startsWith('/') ? pathname : `/${pathname}`;
  if (base !== '/' && rest.startsWith(base)) rest = `/${rest.slice(base.length)}`;
  return /^\/store\/[^/]+\/help\/?$/.test(rest);
}
