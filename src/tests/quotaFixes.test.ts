import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { productImageNeedsReplacement } from '../services/productImageSearch';
import {
  IMAGE_MAX_DIMENSION,
  IMAGE_TARGET_CHARS,
  MAX_IMAGE_DATA_URL_CHARS,
} from '../utils/imageCompression';

// Guard for the Firestore daily-quota exhaustion (2026-12-23 and again
// 2026-12-24): embedded data-URL photos inflated every catalog read,
// a guest storefront subscribed to every organization's catalog AND
// fetched its own catalog by slug, and each automatic photo rewrote
// the whole product plus an audit log.

const read = (rel: string) =>
  readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('automatic photos replace missing and embedded-heavy images', () => {
  assert.equal(productImageNeedsReplacement(null), true);
  assert.equal(productImageNeedsReplacement(undefined), true);
  assert.equal(productImageNeedsReplacement(''), true);
  assert.equal(productImageNeedsReplacement('data:image/webp;base64,AAAA'), true);
  assert.equal(
    productImageNeedsReplacement('https://images.pexels.com/photos/1/x.jpeg'),
    false
  );
});

test('automatic photos save URLs, never downloaded bytes', () => {
  const modal = read('components/org/AutoProductImagesModal.tsx');
  assert.ok(!modal.includes('compressImageBlob'), 'no byte compression in modal');
  assert.ok(!modal.includes('downloadUsableImage'), 'no download-to-data-url');
  assert.ok(modal.includes('verifyImageUrl'));
  assert.ok(modal.includes('productImageNeedsReplacement'));
  const service = read('services/firestoreDataService.ts');
  assert.ok(service.includes('export async function updateProductImageDoc'));
  assert.ok(service.includes('imageDataUrl: imageUrl'));
  const context = read('contexts/PlatformContext.tsx');
  assert.ok(context.includes('updateProductImageDoc(orgId, product.id, imageUrl)'));
});

test('guest storefront does not subscribe to every catalog', () => {
  const context = read('contexts/PlatformContext.tsx');
  assert.ok(
    !context.includes('Boolean(storefrontSlug) ||'),
    'storefront slug must not enable catalog subscriptions for all orgs'
  );
  assert.ok(context.includes("session?.role === 'platform_admin' || session?.orgId === orgId"));
  assert.ok(
    context.includes("storefrontSlug && session?.role !== 'platform_admin' && !session?.orgId"),
    'guest storefront skips the all-organizations directory subscriptions'
  );
  const storefront = read('pages/storefront/CustomerStorefront.tsx');
  assert.ok(storefront.includes('fetchStorefrontBySlug(storeSlug)'));
  assert.ok(
    storefront.includes('[firebaseReady, storeSlug, resolveAttempt]'),
    'slug catalog fetched once per slug, not per directory snapshot'
  );
});

test('manual image uploads target far below the rules cap', () => {
  for (const kind of ['logo', 'product', 'banner'] as const) {
    assert.ok(IMAGE_TARGET_CHARS[kind] < MAX_IMAGE_DATA_URL_CHARS / 3, kind);
  }
  assert.ok(IMAGE_MAX_DIMENSION.product <= 800);
  assert.ok(IMAGE_MAX_DIMENSION.logo <= 384);
});

test('browser cache strips embedded images', () => {
  const storage = read('services/storageService.ts');
  assert.ok(storage.includes('stripEmbedded'));
  assert.ok(storage.includes("url.startsWith('data:')"));
});
