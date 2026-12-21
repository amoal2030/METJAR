import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  imageSearchQueries,
  parseOpenverseResults,
  parseWikimediaResults,
  searchProductImages,
  IMAGE_SEARCH_FAILED_MESSAGE,
} from '../services/productImageSearch';

// Guard for «إضافة صور للمنتجات تلقائياً» (2026-12-21): one press
// searches an openly licensed photo per product and saves it without
// manual picking. Arabic food names must map to the English terms
// Commons indexes, non-images must be excluded, a busy Commons must
// fall back instead of failing the run, and existing photos must not
// be replaced unless the manager explicitly chooses all products.

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('Arabic food names map to English search terms first', () => {
  assert.deepEqual(imageSearchQueries('بروستد عادي (4 قطع)'), [
    'fried chicken',
    'بروستد عادي (4 قطع)',
  ]);
  assert.equal(imageSearchQueries('بيتزا سبيشل')[0], 'pizza');
  assert.equal(imageSearchQueries('سندويش شاورما صاروخ')[0], 'shawarma');
  assert.equal(imageSearchQueries('عصير مانجو')[0], 'mango juice');
  assert.equal(imageSearchQueries('عصير كوكتيل')[0], 'fresh juice');
  assert.deepEqual(imageSearchQueries('Pizza Margherita'), ['Pizza Margherita']);
  assert.deepEqual(imageSearchQueries('  '), []);
});

test('wikimedia results keep only usable images, in search order', () => {
  const results = parseWikimediaResults({
    query: {
      pages: {
        '2': {
          pageid: 2,
          title: 'File:Menu scan.pdf',
          index: 2,
          imageinfo: [
            {
              thumburl: 'https://thumb.wikimedia.org/x/400px-Menu.jpg',
              url: 'https://upload.wikimedia.org/x/Menu.pdf',
              mime: 'application/pdf',
            },
          ],
        },
        '1': {
          pageid: 1,
          title: 'File:Fried_chicken.jpg',
          index: 1,
          imageinfo: [
            {
              thumburl:
                'https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/Fried_chicken.jpg/400px-Fried_chicken.jpg',
              url: 'https://upload.wikimedia.org/wikipedia/commons/a/ab/Fried_chicken.jpg',
              descriptionurl:
                'https://commons.wikimedia.org/wiki/File:Fried_chicken.jpg',
              mime: 'image/jpeg',
              extmetadata: { LicenseShortName: { value: 'CC BY-SA 4.0' } },
            },
          ],
        },
        '3': { pageid: 3, title: 'File:No info.jpg', index: 3 },
      },
    },
  });
  assert.equal(results.length, 1);
  assert.equal(results[0].title, 'Fried chicken');
  assert.equal(results[0].license, 'CC BY-SA 4.0');
  assert.equal(results[0].fullUrl, results[0].thumbUrl);
});

test('openverse results exclude mature and non-image items', () => {
  const results = parseOpenverseResults({
    results: [
      {
        id: 'a',
        title: 'Pizza',
        url: 'https://example.org/pizza.jpg',
        thumbnail: 'https://example.org/pizza-thumb.jpg',
        foreign_landing_url: 'https://example.org/pizza-page',
        license: 'by',
        license_version: '4.0',
        filetype: 'jpg',
      },
      { id: 'b', url: 'https://example.org/x.jpg', mature: true, filetype: 'jpg' },
      { id: 'c', url: 'https://example.org/x.svg', filetype: 'svg' },
      { id: 'd', filetype: 'jpg' },
    ],
  });
  assert.equal(results.length, 1);
  assert.equal(results[0].license, 'CC BY 4.0');
  assert.equal(results[0].source, 'openverse');
});

const jsonResponse = (body: unknown, ok = true, status = 200) => ({
  ok,
  status,
  json: async () => body,
});

test('busy commons falls back to openverse instead of failing', async () => {
  const busy = { error: { code: 'cirrussearch-too-busy-error' } };
  const fetchFn = async (url: string) =>
    url.includes('openverse')
      ? jsonResponse({
          results: [
            { id: 'a', title: 'Pizza', url: 'https://example.org/p.jpg', filetype: 'jpg' },
          ],
        })
      : jsonResponse(busy);
  const results = await searchProductImages('بيتزا سبيشل', fetchFn, 0);
  assert.equal(results.length, 1);
  assert.equal(results[0].source, 'openverse');
});

test('no results anywhere returns empty; unreachable sources throw Arabic', async () => {
  const empty = async () => jsonResponse({ query: { pages: {} }, results: [] });
  assert.deepEqual(await searchProductImages('بيتزا', empty, 0), []);

  const down = async () => {
    throw new Error('network');
  };
  await assert.rejects(
    searchProductImages('بيتزا', down, 0),
    new RegExp(IMAGE_SEARCH_FAILED_MESSAGE.slice(0, 20))
  );
});

test('auto-images UI: scope, progress, stop, report, no silent replace', () => {
  const modal = read('../components/org/AutoProductImagesModal.tsx');
  assert.match(modal, /المنتجات بلا صورة فقط/);
  assert.match(modal, /استبدال الصور الحالية أيضاً/);
  assert.match(modal, /scope === 'all' \|\| !p\.imageDataUrl/);
  assert.match(modal, /تم \$\{done\} من \$\{total\}/);
  assert.match(modal, /stopRef\.current = true/);
  assert.match(modal, /أُضيفت صورة لـ/);
  assert.match(modal, /بقيت بلا صورة/);
  // Broken candidates are skipped for the next result.
  assert.match(modal, /if \(!dataUrl\) continue/);

  const catalog = read('../pages/org/sections/CatalogAndMarketingSections.tsx');
  assert.match(catalog, /إضافة صور للمنتجات تلقائياً/);
  assert.match(catalog, /AutoProductImagesModal/);
  assert.match(catalog, /onSaveImage=/);
});
