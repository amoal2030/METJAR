import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appHomePath,
  extractStoreSlugFromPath,
  isStorefrontHelpPath,
  storefrontHelpPath,
  normalizeBasePath,
  storefrontPath,
  storefrontUrl,
} from '../utils/storefrontRouting';

const PAGES_BASE = '/METJAR/';

test('storefront links include the GitHub Pages base path', () => {
  assert.equal(storefrontPath('borost', PAGES_BASE), '/METJAR/store/borost');
  assert.equal(
    storefrontUrl('borost', 'https://amoal2030.github.io', PAGES_BASE),
    'https://amoal2030.github.io/METJAR/store/borost',
  );
  assert.equal(appHomePath(PAGES_BASE), '/METJAR/');
});

test('direct load of a shared storefront URL resolves the slug', () => {
  assert.equal(extractStoreSlugFromPath('/METJAR/store/borost', PAGES_BASE), 'borost');
  assert.equal(extractStoreSlugFromPath('/METJAR/store/test-store/', PAGES_BASE), 'test-store');
  // Legacy root-relative links still resolve where the SPA is served.
  assert.equal(extractStoreSlugFromPath('/store/borost', PAGES_BASE), 'borost');
});

test('root deployment keeps plain /store/<slug> links', () => {
  assert.equal(storefrontPath('borost', '/'), '/store/borost');
  assert.equal(extractStoreSlugFromPath('/store/borost', '/'), 'borost');
  assert.equal(appHomePath('/'), '/');
});

test('generated and parsed paths round-trip, including encoded slugs', () => {
  const path = storefrontPath('متجر تجريبي', PAGES_BASE);
  assert.equal(path, `/METJAR/store/${encodeURIComponent('متجر تجريبي')}`);
  assert.equal(extractStoreSlugFromPath(path, PAGES_BASE), 'متجر تجريبي');
});

test('non-storefront paths do not resolve to a store', () => {
  assert.equal(extractStoreSlugFromPath('/METJAR/', PAGES_BASE), null);
  assert.equal(extractStoreSlugFromPath('/METJAR/store/', PAGES_BASE), null);
  assert.equal(extractStoreSlugFromPath('/METJAR/store/borost/extra', PAGES_BASE), null);
  assert.equal(extractStoreSlugFromPath('/OTHER/store/borost', PAGES_BASE), null);
  assert.equal(extractStoreSlugFromPath('/METJAR/store/%E0%A4%A', PAGES_BASE), null);
});

test('base path normalization tolerates workflow variants', () => {
  assert.equal(normalizeBasePath('/METJAR'), '/METJAR/');
  assert.equal(normalizeBasePath('METJAR/'), '/METJAR/');
  assert.equal(normalizeBasePath('./'), '/');
  assert.equal(normalizeBasePath(''), '/');
});

test('store help is a standalone subpage', () => {
  assert.equal(storefrontHelpPath('borost', PAGES_BASE), '/METJAR/store/borost/help');
  assert.equal(extractStoreSlugFromPath('/METJAR/store/borost/help', PAGES_BASE), 'borost');
  assert.equal(isStorefrontHelpPath('/METJAR/store/borost/help', PAGES_BASE), true);
  assert.equal(isStorefrontHelpPath('/METJAR/store/borost', PAGES_BASE), false);
});
