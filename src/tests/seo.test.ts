import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { PRIVATE_SEO, PUBLIC_SEO, storefrontSeo } from '../services/seo';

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
