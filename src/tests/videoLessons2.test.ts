import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { storefrontSeo, PLATFORM_OG_IMAGE_URL } from '../services/seo';
import { PAID_STORE_TEMPLATES, TEMPLATE_LAYOUTS } from '../services/storeTemplates';
import {
  decodeDomainRequest, dnsRecordsFor, domainErrorAr, encodeDomainRequest, slugForHostname,
} from '../services/customDomain';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');

test('per-store share preview carries store name/description/https logo', () => {
  const seo = storefrontSeo('borost', { name: 'برستد مشوار', description: 'ألذ برستد', logoUrl: 'https://x.test/logo.png' });
  assert.match(seo.title, /برستد مشوار/);
  assert.equal(seo.description, 'ألذ برستد');
  assert.equal(seo.image, 'https://x.test/logo.png');
  // data: logo can never be og:image for crawlers -> platform card
  const fallback = storefrontSeo('borost', { name: 'برستد', logoUrl: 'data:image/png;base64,AAA' });
  assert.equal(fallback.image, PLATFORM_OG_IMAGE_URL);
  assert.match(storefrontSeo('borost').title, /متجر إلكتروني/);
});

test('mobile safety CSS: dvh, no horizontal shake, 16px fields, 44px targets', () => {
  const css = read('../index.css');
  assert.match(css, /overflow-x: clip/);
  assert.match(css, /100dvh/);
  assert.match(css, /font-size: max\(16px/);
  assert.match(css, /min-height: 44px/);
  assert.match(css, /metjar-skeleton/);
  assert.match(css, /metjar-hold-fill/);
  assert.match(css, /metjar-sliding-pill/);
  assert.match(css, /metjar-search-expand/);
  assert.match(css, /metjar-orbit-track/);
});

test('named premium styles + orbit menu exist as paid templates only', () => {
  for (const layout of ['glass', 'bento', 'swiss', 'clay', 'orbit'] as const) {
    assert.ok(TEMPLATE_LAYOUTS.includes(layout));
    const tpl = PAID_STORE_TEMPLATES.find((t) => t.layout === layout);
    assert.ok(tpl, layout);
    assert.equal(tpl!.kind, 'premium_template');
    assert.ok(tpl!.palette);
  }
});

test('domain for every organization: validation, DNS, round-trip, routing', () => {
  assert.equal(domainErrorAr('subdomain', 'borost'), null);
  assert.ok(domainErrorAr('subdomain', 'admin'));
  assert.ok(domainErrorAr('subdomain', 'اسم عربي'));
  assert.equal(domainErrorAr('own', 'www.my-restaurant.com'), null);
  assert.ok(domainErrorAr('own', 'not a domain'));
  assert.ok(domainErrorAr('own', 'amoal2030.github.io'));
  const req = { kind: 'own' as const, hostname: 'www.my-restaurant.com', status: 'dns_pending' as const, requestedAt: '2027-01-01' };
  assert.deepEqual(decodeDomainRequest(encodeDomainRequest(req)), req);
  const records = dnsRecordsFor(req, 'borost');
  assert.equal(records[0].type, 'CNAME');
  assert.match(records[1].value, /metjar-verify=borost/);
  assert.equal(slugForHostname('www.my-restaurant.com',
    [{ slug: 'borost', request: { ...req, status: 'active' } }]), 'borost');
  assert.equal(slugForHostname('www.my-restaurant.com',
    [{ slug: 'borost', request: req }]), null); // not active yet
  assert.equal(slugForHostname('borost.example.com',
    [{ slug: 'borost', request: { kind: 'subdomain', hostname: 'borost', status: 'active', requestedAt: '' } }],
    'example.com'), 'borost');
});

test('search pages exist and are in the sitemap', () => {
  const sitemap = read('../../public/sitemap.xml');
  for (const slug of ['qr-menu', 'pos-cashier', 'loyalty']) {
    assert.match(sitemap, new RegExp(`/${slug}/`));
    const page = read(`../../public/${slug}/index.html`);
    assert.match(page, /og:image/);
    assert.match(page, /موقعي الإلكتروني/);
  }
});
