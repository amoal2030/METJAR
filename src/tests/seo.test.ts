import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  applyFavicon,
  faviconTypeFor,
  PLATFORM_FAVICON_URL,
  PRIVATE_SEO,
  PUBLIC_SEO,
  resolveFaviconHref,
  storefrontSeo,
} from '../services/seo';

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

test('landing head has Arabic SEO, canonical, social cards and structured data', () => {
  const html = read('index.html');
  for (const phrase of [
    'منصة متاجر إلكترونية للمطاعم والكافيهات والبقالة في السعودية',
    'rel="canonical" href="https://amoal2030.github.io/METJAR/"',
    'property="og:image" content="https://amoal2030.github.io/METJAR/og-image.png"',
    'name="twitter:card" content="summary_large_image"',
    '"@type": "Organization"',
    '"@type": "SoftwareApplication"',
    '"@type": "FAQPage"',
    '<noscript>',
  ]) assert.ok(html.includes(phrase), phrase);
  const jsonLd = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(jsonLd);
  assert.equal(JSON.parse(jsonLd)['@graph'].length, 4);
});

test('robots and sitemap expose only real public METJAR paths', () => {
  const robots = read('public/robots.txt');
  const sitemap = read('public/sitemap.xml');
  assert.ok(robots.includes('Sitemap: https://amoal2030.github.io/METJAR/sitemap.xml'));
  for (const path of ['', 'restaurants/', 'cafes/', 'grocery/', 'hospitals/', 'pricing/']) {
    assert.ok(sitemap.includes(`<loc>https://amoal2030.github.io/METJAR/${path}</loc>`), path);
    if (path) assert.ok(existsSync(new URL(`../../public/${path}index.html`, import.meta.url)), path);
  }
  assert.ok(!sitemap.includes('/store/borost'), 'test storefront must not be submitted');
  assert.ok(existsSync(new URL('../../public/og-image.png', import.meta.url)));
});

test('sector pages are indexable, canonical and carry FAQ structured data', () => {
  for (const slug of ['restaurants', 'cafes', 'grocery', 'hospitals', 'pricing']) {
    const html = read(`public/${slug}/index.html`);
    assert.ok(html.includes(`rel="canonical" href="https://amoal2030.github.io/METJAR/${slug}/"`), slug);
    assert.ok(html.includes('name="robots" content="index,follow'), slug);
    assert.ok(html.includes('"@type": "FAQPage"'), slug);
    assert.ok(html.includes('<h1>'), slug);
  }
});

test('private dashboards are noindex while public surfaces stay indexable', () => {
  assert.match(PUBLIC_SEO.robots, /^index,follow/);
  assert.match(PRIVATE_SEO.robots, /^noindex,nofollow/);
  assert.equal(storefrontSeo('my store').canonical, 'https://amoal2030.github.io/METJAR/store/my%20store');
  const app = read('src/App.tsx');
  assert.ok(app.includes('applySeo(privateDashboard ? PRIVATE_SEO : PUBLIC_SEO)'));
  assert.ok(app.includes("session?.role === 'platform_admin'"));
  assert.ok(app.includes("session?.role === 'employee'"));
});

test('renamed to موقعي الإلكتروني with awning-in-browser-window mark, no ميم; technical ids unchanged', async () => {
  const { readFileSync } = await import('node:fs');
  const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');
  for (const rel of [
    '../../index.html',
    '../pages/LandingAndAuthPage.tsx',
    '../layouts/DashboardLayout.tsx',
    '../pages/storefront/CustomerStorefront.tsx',
    '../services/helpCenter.ts',
    '../services/seo.ts',
    '../../public/pricing/index.html',
  ]) {
    const text = read(rel);
    assert.match(text, /موقعي الإلكتروني/, rel);
    assert.doesNotMatch(text.replaceAll('/METJAR/', ''), /مِتجار/, rel);
  }
  assert.match(read('../../index.html'), /https:\/\/amoal2030\.github\.io\/METJAR\//);
  assert.match(read('../components/common/BrandMark.tsx'), /Storefront awning/);
  assert.doesNotMatch(read('../components/common/BrandMark.tsx'), /ميم: loop/);
  assert.match(read('../../public/favicon.svg'), /stroke="#C9A227"/);
  const { platformSettingsFromFirestore } = await import('../services/firestoreDataService');
  assert.equal(
    platformSettingsFromFirestore({ platformName: 'مِتجار | METJAR' }).platformName,
    'موقعي الإلكتروني'
  );
});

test('storefront tab icon is the organization logo, platform mark elsewhere', () => {
  const logo = 'data:image/webp;base64,UklGRg==';
  assert.equal(resolveFaviconHref(logo), logo);
  assert.equal(resolveFaviconHref('https://example.com/logo.png'), 'https://example.com/logo.png');
  // No logo, or an unsafe saved value, keeps the platform mark.
  assert.equal(resolveFaviconHref(null), PLATFORM_FAVICON_URL);
  assert.equal(resolveFaviconHref(undefined), PLATFORM_FAVICON_URL);
  assert.equal(resolveFaviconHref('javascript:alert(1)'), PLATFORM_FAVICON_URL);
  assert.equal(resolveFaviconHref('data:image/svg+xml;base64,PHNjcmlwdD4='), PLATFORM_FAVICON_URL);
  assert.equal(faviconTypeFor(logo), 'image/webp');
  assert.equal(faviconTypeFor(PLATFORM_FAVICON_URL), 'image/svg+xml');
  assert.equal(faviconTypeFor('https://example.com/logo.jpg?v=2'), 'image/jpeg');

  // applyFavicon replaces the icon link element (Chrome repaint) and
  // restoring with null brings the platform mark back.
  const links: Array<Record<string, unknown>> = [];
  const head = {
    querySelectorAll: () => links.filter((l) => l.rel === 'icon'),
    appendChild: (el: Record<string, unknown>) => { links.push(el); },
  };
  const fakeDocument = {
    head,
    createElement: () => {
      const el: Record<string, unknown> = {};
      el.remove = () => { links.splice(links.indexOf(el), 1); };
      return el;
    },
  };
  const original = (globalThis as Record<string, unknown>).document;
  (globalThis as Record<string, unknown>).document = fakeDocument;
  try {
    applyFavicon(logo);
    assert.equal(links.length, 1);
    assert.equal(links[0].href, logo);
    assert.equal(links[0].type, 'image/webp');
    applyFavicon(null);
    assert.equal(links.length, 1);
    assert.equal(links[0].href, PLATFORM_FAVICON_URL);
    assert.equal(links[0].type, 'image/svg+xml');
  } finally {
    (globalThis as Record<string, unknown>).document = original;
  }

  // Wiring: the storefront applies its store logo and restores the
  // platform mark on exit; App restores it on non-store surfaces.
  const storefront = read('src/pages/storefront/CustomerStorefront.tsx');
  assert.ok(storefront.includes('applyFavicon(storeLogoDataUrl)'));
  assert.ok(storefront.includes('return () => applyFavicon(null)'));
  assert.ok(read('src/App.tsx').includes('applyFavicon(null)'));
});
