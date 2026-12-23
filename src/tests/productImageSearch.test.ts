import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import {
  imageSearchQueries,
  parseOpenverseResults,
  parseWikimediaResults,
  rankProductImageResults,
  searchProductImages,
  searchProductImagesFallback,
  IMAGE_SEARCH_FAILED_MESSAGE,
} from '../services/productImageSearch';
import {
  PEXELS_LIBRARY,
  pexelsGroupForProduct,
  pexelsUrlsForProduct,
} from '../services/pexelsImageLibrary';

// Guard for «إضافة صور للمنتجات تلقائياً» (2026-12-21): one press
// searches an openly licensed photo per product and saves it without
// manual picking. Arabic food names must map to the English terms
// Commons indexes, non-images must be excluded, a busy Commons must
// fall back instead of failing the run, and existing photos must not
// be replaced unless the manager explicitly chooses all products.

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

const jsonResponse = (body: unknown, ok = true, status = 200) => ({
  ok,
  status,
  json: async () => body,
});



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

test('queries are built on the category, not the bare product name', () => {
  // «طبقات» alone dragged in rock strata; the category fixes it.
  assert.deepEqual(imageSearchQueries('طبقات', 'العصائر'), [
    'layered fruit juice',
    'عصير طبقات',
    'layered fruit drink',
    'juice',
  ]);
  assert.equal(
    imageSearchQueries('نسكافيه حليب', 'المشروبات الساخنة')[1],
    'مشروب ساخن نسكافيه حليب'
  );
  assert.equal(imageSearchQueries('بيتزا سبيشل', 'البيتزا')[0], 'special pizza');
  assert.equal(imageSearchQueries('باستا نقانق', 'الباستا')[0], 'sausage pasta');
  assert.equal(imageSearchQueries('حمص', 'المقبلات')[0], 'hummus appetizer');
  assert.equal(
    imageSearchQueries('فطيرة فاهيتا الدجاج', 'الفطائر')[0],
    'fajita chicken savory pastry'
  );
  assert.equal(imageSearchQueries('بروستد عادي (4 قطع)', 'البروستد')[0], 'regular fried chicken');
  // Category alone is only the last resort.
  const queries = imageSearchQueries('مشوي مشكل', 'المشويات والإيدامات');
  assert.equal(queries[queries.length - 1], 'grilled food');
  assert.match(queries[0], /mixed/);
  assert.match(queries[0], /grilled/);
});

test('ranking rejects non-food and branded titles, prefers category relevance', () => {
  const mk = (title: string, description = '') => ({
    id: title,
    title,
    description,
    thumbUrl: 'https://example.org/t.jpg',
    fullUrl: 'https://example.org/f.jpg',
    sourceUrl: 'https://example.org/p',
    license: '',
    source: 'wikimedia' as const,
  });
  const ranked = rankProductImageResults(
    [
      mk('Rock strata layers', 'geology landscape woman'),
      mk('Layered fruit juice glass', 'fresh juice layers'),
      mk('Cafe interior', 'layered juice drink'),
      mk('Duck blaster cocktail shooter', 'orange juice layered cocktail'),
    ],
    'طبقات',
    'العصائر'
  );
  assert.deepEqual(ranked.map((r) => r.title), ['Layered fruit juice glass']);

  const chicken = rankProductImageResults(
    [mk("KFC fried chicken bucket"), mk('Fried chicken plate')],
    'بروستد عادي',
    'البروستد'
  );
  assert.deepEqual(chicken.map((r) => r.title), ['Fried chicken plate']);

  // «بيبسي» must not settle for orange juice from its category.
  const pepsi = rankProductImageResults(
    [mk('Orange juice in a glass'), mk('Pepsi cola can')],
    'بيبسي',
    'العصائر'
  );
  assert.deepEqual(pepsi.map((r) => r.title), ['Pepsi cola can']);
});

test('search skips an irrelevant batch and tries the next query', async () => {
  const page = (title: string) => ({
    query: {
      pages: {
        '1': {
          pageid: 1,
          title: `File:${title}.jpg`,
          index: 1,
          imageinfo: [
            {
              thumburl: 'https://thumb.wikimedia.org/x/800px-a.jpg',
              url: 'https://upload.wikimedia.org/x/a.jpg',
              mime: 'image/jpeg',
            },
          ],
        },
      },
    },
  });
  let calls = 0;
  const fetchFn = async () =>
    jsonResponse(page(calls++ === 0 ? 'Rock strata' : 'Layered juice glass'));
  const results = await searchProductImagesFallback('طبقات', 'العصائر', fetchFn, 0);
  assert.equal(results[0]?.title, 'Layered juice glass');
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
  const results = await searchProductImagesFallback('بيتزا سبيشل', fetchFn, 0);
  assert.equal(results.length, 1);
  assert.equal(results[0].source, 'openverse');
});

test('no results anywhere returns empty; unreachable sources throw Arabic', async () => {
  const empty = async () => jsonResponse({ query: { pages: {} }, results: [] });
  assert.deepEqual(await searchProductImagesFallback('بيتزا', empty, 0), []);

  const down = async () => {
    throw new Error('network');
  };
  await assert.rejects(
    searchProductImagesFallback('بيتزا', down, 0),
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
  // Search is built on the product's category («عصير طبقات»).
  assert.match(modal, /categories\.find/);
  assert.match(modal, /searchProductImages\(product\.name, categoryName\)/);
  // Pexels first, named in the UI; download failure falls back live.
  assert.match(modal, /Pexels/);
  assert.match(modal, /searchProductImagesFallback/);
  assert.match(modal, /results\[0\]\?\.source === 'pexels'/);

  const catalog = read('../pages/org/sections/CatalogAndMarketingSections.tsx');
  assert.match(catalog, /إضافة صور للمنتجات تلقائياً/);
  assert.match(catalog, /AutoProductImagesModal/);
  assert.match(catalog, /onSaveImage=/);
  assert.match(catalog, /categories=\{categories\}/);
});

test('pexels library: real verified urls only, every group covered', () => {
  for (const [group, urls] of Object.entries(PEXELS_LIBRARY)) {
    assert.ok(urls.length >= 2, `${group} needs alternatives`);
    for (const url of urls) {
      assert.match(url, /^https:\/\/images\.pexels\.com\/photos\/\d+\//);
    }
  }
});

test('pexels matching follows product + category (محمد screenshot)', () => {
  assert.equal(pexelsGroupForProduct('بيتزا جبن سائل', 'البيتزا'), 'pizzaCheese');
  assert.equal(pexelsGroupForProduct('شاورما تست مع الجبن', 'الشاورما'), 'shawarma');
  assert.equal(pexelsGroupForProduct('أفوكادو', 'العصائر'), 'avocadoJuice');
  assert.equal(pexelsGroupForProduct('أصابع دجاج عادي (7 قطع)', 'البروستد'), 'friedChicken');
  assert.equal(pexelsGroupForProduct('فطيرة جبن موزاريلا', 'الفطائر'), 'pastryCheese');
  assert.equal(pexelsGroupForProduct('شاي سادة', 'المشروبات الساخنة'), 'tea');
  assert.equal(pexelsGroupForProduct('طبقات', 'العصائر'), 'layeredJuice');
  assert.equal(pexelsGroupForProduct('بروستد عادي (4 قطع)', 'البروستد'), 'friedChicken');
  assert.equal(pexelsGroupForProduct('مشوي مشكل', 'المشويات والإيدامات'), 'mixedGrill');
  assert.equal(pexelsGroupForProduct('حمص', 'المقبلات'), 'hummus');
  // Unknown product still covered by its category; no category, no guess.
  assert.equal(pexelsGroupForProduct('صنف البيت', 'البيتزا'), 'pizza');
  assert.equal(pexelsGroupForProduct('صنف غامض'), undefined);
});

test('pexels choice is stable per product and varies across similar ones', () => {
  const a = pexelsUrlsForProduct('بيتزا جبن سائل', 'البيتزا');
  assert.deepEqual(a, pexelsUrlsForProduct('بيتزا جبن سائل', 'البيتزا'));
  const firsts = new Set(
    ['بيتزا جبن', 'بيتزا موزاريلا', 'بيتزا جبن سائل', 'بيتزا جبن موزاريلا', 'بيتزا جبن خاص', 'بيتزا جبن كبير']
      .map((name) => pexelsUrlsForProduct(name, 'البيتزا')[0])
  );
  assert.ok(firsts.size > 1, 'similar products must not all share one photo');
});

test('automatic search uses pexels first without network, fallback otherwise', async () => {
  let calls = 0;
  const fetchFn = async () => {
    calls++;
    return jsonResponse({ query: { pages: {} }, results: [] });
  };
  const results = await searchProductImages('أفوكادو', 'العصائر', fetchFn, 0);
  assert.equal(calls, 0);
  assert.ok(results.length >= 2);
  assert.equal(results[0].source, 'pexels');
  assert.match(results[0].fullUrl, /^https:\/\/images\.pexels\.com\/photos\/\d+\//);
  assert.match(results[0].fullUrl, /w=800/);

  // Not covered by the library: live fallback runs.
  const uncovered = await searchProductImages('صنف غامض', undefined, fetchFn, 0);
  assert.ok(calls > 0);
  assert.deepEqual(uncovered, []);
});
