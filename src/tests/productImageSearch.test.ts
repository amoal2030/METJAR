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

test('ranking rejects cartoon, hands, gloves, and branded bottles', () => {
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
      mk('Cartoon salad illustration', 'vector clipart salad'),
      mk('Hands holding salad bowl', 'person holding salad'),
      mk('Gloved hands cutting burger', 'burger gloves'),
      mk('Lemonade bottle with label', 'branded bottle lemonade'),
      mk('Fresh salad bowl', 'green salad plate'),
    ],
    'سلطة',
    'السلطات'
  );
  assert.deepEqual(ranked.map((r) => r.title), ['Fresh salad bowl']);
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
  assert.match(modal, /المنتجات بلا صورة أو بصورة مضمّنة ثقيلة/);
  assert.match(modal, /استبدال الصور الحالية أيضاً/);
  assert.match(modal, /scope === 'all' \|\| productImageNeedsReplacement\(p\.imageDataUrl\)/);
  assert.match(modal, /تم \$\{done\} من \$\{total\}/);
  assert.match(modal, /stopRef\.current = true/);
  assert.match(modal, /أُضيفت صورة لـ/);
  assert.match(modal, /بقيت بلا صورة/);
  // Broken candidates are skipped for the next result.
  assert.match(modal, /if \(!imageUrl\) continue/);
  // Search is built on the product's category («عصير طبقات»).
  assert.match(modal, /categories\.find/);
  assert.match(modal, /searchProductImages\(product\.name, categoryName\)/);
  // Pexels first and named in the UI. A library-covered product
  // never falls back to the weaker live search (branded bottles,
  // gloved hands, cartoon salad reached the storefront that way).
  assert.match(modal, /Pexels/);
  assert.doesNotMatch(modal, /searchProductImagesFallback/);
  assert.match(modal, /usedPhotoIds/);
  assert.match(modal, /يبقى المنتج بلا صورة/);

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

// محمد actual menu (upload.pdf, 2026-12-21): every one of the 188
// products in 11 categories must match the Pexels library, so none
// can fall through to the weaker live fallback.
const MESHAR_MENU_188: Array<[string, string]> = [
  ["نسكافيه حليب", "المشروبات الساخنة"],
  ["نسكافيه سادة", "المشروبات الساخنة"],
  ["حليب عدني", "المشروبات الساخنة"],
  ["حليب كرك", "المشروبات الساخنة"],
  ["شاي حليب", "المشروبات الساخنة"],
  ["شاي سادة", "المشروبات الساخنة"],
  ["فافخينة", "العصائر"],
  ["عور قلب", "العصائر"],
  ["طبقات", "العصائر"],
  ["عرايسي", "العصائر"],
  ["أصفهاني", "العصائر"],
  ["شمندر", "العصائر"],
  ["فراولة حليب", "العصائر"],
  ["حبحب", "العصائر"],
  ["موز", "العصائر"],
  ["موز حليب", "العصائر"],
  ["شمام", "العصائر"],
  ["أفوكادو", "العصائر"],
  ["أفوكادو مانجو", "العصائر"],
  ["زنجبيل ليمون", "العصائر"],
  ["تفاح", "العصائر"],
  ["برتقال ليمون", "العصائر"],
  ["مانجو جاهز", "العصائر"],
  ["مانجو حليب طازج", "العصائر"],
  ["كوكتيل", "العصائر"],
  ["رمان", "العصائر"],
  ["جوافة", "العصائر"],
  ["برتقال كبس", "العصائر"],
  ["برتقال خلاط", "العصائر"],
  ["فيمتو", "العصائر"],
  ["تانج", "العصائر"],
  ["كركديه", "العصائر"],
  ["ليمون", "العصائر"],
  ["ليمون نعناع", "العصائر"],
  ["كيوي", "العصائر"],
  ["أناناس", "العصائر"],
  ["عصير ربيع", "العصائر"],
  ["ماء", "العصائر"],
  ["بيبسي", "العصائر"],
  ["بروستد عادي (4 قطع)", "البروستد"],
  ["بروستد حراق (4 قطع)", "البروستد"],
  ["كرسبي دجاج عادي (4 قطع)", "البروستد"],
  ["كرسبي دجاج حراق (4 قطع)", "البروستد"],
  ["أصابع دجاج حراق (7 قطع)", "البروستد"],
  ["أصابع دجاج عادي (7 قطع)", "البروستد"],
  ["قطع جمبري عادي (10 قطع)", "البروستد"],
  ["قطع جمبري حراق (10 قطع)", "البروستد"],
  ["فيليه سمك عادي (4 قطع)", "البروستد"],
  ["فيليه سمك حراق (4 قطع)", "البروستد"],
  ["صحن فيليه عادي", "البروستد"],
  ["صحن فيليه حراق", "البروستد"],
  ["مكسي فود", "البروستد"],
  ["صحن ثوم", "البروستد"],
  ["حبة دجاج فحم مع الرز", "المشويات والإيدامات"],
  ["نص دجاج فحم", "المشويات والإيدامات"],
  ["نص دجاج فحم سادة", "المشويات والإيدامات"],
  ["حبة دجاج مضغوط", "المشويات والإيدامات"],
  ["نص حبة دجاج مضغوط", "المشويات والإيدامات"],
  ["رز أبيض سادة", "المشويات والإيدامات"],
  ["رز بخاري", "المشويات والإيدامات"],
  ["مشكل خضار / بامية / ملوخية / مشكل فرن / مسقعة باذنجان", "المشويات والإيدامات"],
  ["خيار باللبن", "المشويات والإيدامات"],
  ["شيش طاووق", "المشويات والإيدامات"],
  ["كباب دجاج (4 أسياخ)", "المشويات والإيدامات"],
  ["كباب لحم (4 أسياخ)", "المشويات والإيدامات"],
  ["أوصال لحم", "المشويات والإيدامات"],
  ["مشوي مشكل", "المشويات والإيدامات"],
  ["جميع أنواع السمك", "المشويات والإيدامات"],
  ["أوصال لحم", "عروض المشويات بالكيلو"],
  ["شيش طاووق", "عروض المشويات بالكيلو"],
  ["كباب لحم", "عروض المشويات بالكيلو"],
  ["كباب دجاج", "عروض المشويات بالكيلو"],
  ["كباب مشكل", "عروض المشويات بالكيلو"],
  ["مشكل لحم", "عروض المشويات بالكيلو"],
  ["مشكل دجاج", "عروض المشويات بالكيلو"],
  ["مشكل أوصال وشيش طاووق", "عروض المشويات بالكيلو"],
  ["مشكل مشاوي", "عروض المشويات بالكيلو"],
  ["وجبة زنجر دجاج على خبز تورتيلا", "الوجبات السريعة"],
  ["وجبة سندويش فيليه حراق", "الوجبات السريعة"],
  ["وجبة سندويش أصابع دجاج", "الوجبات السريعة"],
  ["وجبة رول دجاج كرسبي", "الوجبات السريعة"],
  ["وجبة رول روبيان", "الوجبات السريعة"],
  ["وجبة برجر دجاج عادي", "الوجبات السريعة"],
  ["وجبة برجر لحم", "الوجبات السريعة"],
  ["وجبة زنجر دجاج على خبز برجر", "الوجبات السريعة"],
  ["وجبة برجر دجاج طازج", "الوجبات السريعة"],
  ["وجبة كباب لحم", "الوجبات السريعة"],
  ["وجبة كباب دجاج", "الوجبات السريعة"],
  ["وجبة برجر سمك", "الوجبات السريعة"],
  ["سندويش شاورما صغير", "الشاورما"],
  ["سندويش شاورما صاروخ", "الشاورما"],
  ["سندويش شاورما صغير جبن", "الشاورما"],
  ["سندويش شاورما صاروخ جبن", "الشاورما"],
  ["شاورما تست", "الشاورما"],
  ["شاورما تست مع الجبن", "الشاورما"],
  ["برجر شاورما", "الشاورما"],
  ["برجر شاورما جبن", "الشاورما"],
  ["صحن عربي", "الشاورما"],
  ["صحن عربي جبن", "الشاورما"],
  ["صحن عربي دبل", "الشاورما"],
  ["صحن عربي دبل جبن", "الشاورما"],
  ["صحن شرحات صغير", "الشاورما"],
  ["صحن شرحات وسط", "الشاورما"],
  ["صحن شرحات كبير", "الشاورما"],
  ["بيتزا باللحم", "البيتزا"],
  ["بيتزا دجاج", "البيتزا"],
  ["بيتزا مشكل", "البيتزا"],
  ["بيتزا نقانق", "البيتزا"],
  ["عش البلبل", "البيتزا"],
  ["لبنة عسل", "البيتزا"],
  ["عش البلبل بالزيتون", "البيتزا"],
  ["بيتزا خضار", "البيتزا"],
  ["بيتزا جبن موزاريلا", "البيتزا"],
  ["بيتزا جبن سائل", "البيتزا"],
  ["بيتزا بيض جبن", "البيتزا"],
  ["زعتر جبن", "البيتزا"],
  ["بيتزا زعتر سادة", "البيتزا"],
  ["بيتزا لبنة زعتر", "البيتزا"],
  ["بيتزا شاورما", "البيتزا"],
  ["بيتزا تونا", "البيتزا"],
  ["بيتزا سبيشل", "البيتزا"],
  ["بيتزا بيبروني", "البيتزا"],
  ["بيتزا خضار مع بيبروني", "البيتزا"],
  ["بيتزا رانش", "البيتزا"],
  ["بيتزا باربكيو", "البيتزا"],
  ["بيتزا رانش باربكيو", "البيتزا"],
  ["بيتزا ديناميت", "البيتزا"],
  ["باستا دجاج", "الباستا"],
  ["باستا لحم", "الباستا"],
  ["باستا نقانق", "الباستا"],
  ["باستا خضار", "الباستا"],
  ["فطيرة فاهيتا الدجاج", "الفطائر"],
  ["فطيرة لحم مفروم بالجبن", "الفطائر"],
  ["فطيرة جبن نقانق", "الفطائر"],
  ["فطيرة جبن مكس", "الفطائر"],
  ["فطيرة جبن بالزيتون", "الفطائر"],
  ["فطيرة دجاج سادة", "الفطائر"],
  ["فطيرة جبن بيض", "الفطائر"],
  ["فطيرة دجاج بالبيض", "الفطائر"],
  ["فطيرة لبنة بالجبن", "الفطائر"],
  ["فطيرة لبنة بالزعتر", "الفطائر"],
  ["فطيرة لبنة بالزيتون", "الفطائر"],
  ["فطيرة لبنة بالعسل", "الفطائر"],
  ["فطيرة جبن سادة", "الفطائر"],
  ["فطيرة جبن موزاريلا", "الفطائر"],
  ["فطيرة جبن بالزعتر", "الفطائر"],
  ["فطيرة جبن بالخضار", "الفطائر"],
  ["فطيرة جبن حلوم", "الفطائر"],
  ["فطيرة زعتر خضار", "الفطائر"],
  ["فطيرة زعتر بالجبن", "الفطائر"],
  ["فطيرة زعتر موزاريلا", "الفطائر"],
  ["فطيرة جبن عكاوي", "الفطائر"],
  ["فطيرة سبانخ", "الفطائر"],
  ["فطيرة محمرة", "الفطائر"],
  ["فطيرة قشطة", "الفطائر"],
  ["فطيرة لبنة سادة", "الفطائر"],
  ["فطيرة لبنة بالخضار", "الفطائر"],
  ["فطيرة زعتر سادة", "الفطائر"],
  ["فطائر مشكل صغير", "الفطائر"],
  ["فطائر مشكل كبير", "الفطائر"],
  ["زنجر دجاج تورتيلا", "الساندويشات والبطاطس والمقبلات"],
  ["فيليه حراق", "الساندويشات والبطاطس والمقبلات"],
  ["فيليه عادي", "الساندويشات والبطاطس والمقبلات"],
  ["أصابع دجاج", "الساندويشات والبطاطس والمقبلات"],
  ["رول دجاج كرسبي", "الساندويشات والبطاطس والمقبلات"],
  ["رول روبيان", "الساندويشات والبطاطس والمقبلات"],
  ["رول سمك", "الساندويشات والبطاطس والمقبلات"],
  ["برجر دجاج/لحم بقري/لحم غنم طازج مشوي", "الساندويشات والبطاطس والمقبلات"],
  ["برجر دجاج/لحم عادي", "الساندويشات والبطاطس والمقبلات"],
  ["زنجر برجر", "الساندويشات والبطاطس والمقبلات"],
  ["برجر دجاج طازج", "الساندويشات والبطاطس والمقبلات"],
  ["كباب لحم", "الساندويشات والبطاطس والمقبلات"],
  ["كباب دجاج", "الساندويشات والبطاطس والمقبلات"],
  ["أوصال لحم", "الساندويشات والبطاطس والمقبلات"],
  ["شيش طاووق", "الساندويشات والبطاطس والمقبلات"],
  ["أصابع برجر", "الساندويشات والبطاطس والمقبلات"],
  ["بطاطس كرسبي كبير", "الساندويشات والبطاطس والمقبلات"],
  ["صحن بطاطس صغير", "الساندويشات والبطاطس والمقبلات"],
  ["صحن بطاطس كبير", "الساندويشات والبطاطس والمقبلات"],
  ["بطاطس كرسبي جبن", "الساندويشات والبطاطس والمقبلات"],
  ["صحن بطاطس صغير جبن", "الساندويشات والبطاطس والمقبلات"],
  ["صحن بطاطس كبير جبن", "الساندويشات والبطاطس والمقبلات"],
  ["حمص", "الساندويشات والبطاطس والمقبلات"],
  ["متبل", "الساندويشات والبطاطس والمقبلات"],
  ["حبتين ثوم", "الساندويشات والبطاطس والمقبلات"],
  ["صحن ثوم صغير", "الساندويشات والبطاطس والمقبلات"],
  ["صحن صوص صغير حار", "الساندويشات والبطاطس والمقبلات"],
  ["صحن بطاطس", "الساندويشات والبطاطس والمقبلات"],
];

test('all 188 Meshwar menu products match the Pexels library', () => {
  assert.equal(MESHAR_MENU_188.length, 188);
  const uncovered = MESHAR_MENU_188.filter(
    ([name, category]) => !pexelsGroupForProduct(name, category)
  );
  assert.deepEqual(uncovered, []);
  // Semantic matches behind محمد 2026-12-23 screenshot.
  assert.equal(pexelsGroupForProduct('ليمون', 'العصائر'), 'lemonade');
  assert.equal(pexelsGroupForProduct('فطيرة لبنة بالجبن', 'الفطائر'), 'labnehPastry');
  assert.equal(pexelsGroupForProduct('حبتين ثوم', 'الساندويشات والبطاطس والمقبلات'), 'garlicSauce');
  assert.equal(pexelsGroupForProduct('صحن ثوم', 'البروستد'), 'garlicSauce');
  assert.equal(pexelsGroupForProduct('خيار باللبن', 'المشويات والإيدامات'), 'cucumberYogurt');
  assert.equal(pexelsGroupForProduct('بطاطس كرسبي كبير', 'الساندويشات والبطاطس والمقبلات'), 'fries');
  assert.equal(pexelsGroupForProduct('صحن عربي', 'الشاورما'), 'shawarmaPlate');
  assert.equal(pexelsGroupForProduct('كركديه', 'العصائر'), 'hibiscusJuice');
  assert.equal(pexelsGroupForProduct('ماء', 'العصائر'), 'water');
  // Hot drinks exact type (محمد 2026-12-24): milk tea is creamy
  // karak, plain tea stays dark, نسكافيه splits حليب/سادة.
  assert.equal(pexelsGroupForProduct('شاي حليب', 'المشروبات الساخنة'), 'milkTea');
  assert.equal(pexelsGroupForProduct('حليب كرك', 'المشروبات الساخنة'), 'milkTea');
  assert.equal(pexelsGroupForProduct('حليب عدني', 'المشروبات الساخنة'), 'milkTea');
  assert.equal(pexelsGroupForProduct('كرك', 'المشروبات الساخنة'), 'milkTea');
  assert.equal(pexelsGroupForProduct('عدني', 'المشروبات الساخنة'), 'milkTea');
  assert.equal(pexelsGroupForProduct('شاي سادة', 'المشروبات الساخنة'), 'tea');
  assert.equal(pexelsGroupForProduct('نسكافيه حليب', 'المشروبات الساخنة'), 'coffeeMilk');
  assert.equal(pexelsGroupForProduct('نسكافيه سادة', 'المشروبات الساخنة'), 'coffeeBlack');
  assert.equal(pexelsGroupForProduct('كابتشينو', 'المشروبات الساخنة'), 'coffeeMilk');
  assert.equal(pexelsGroupForProduct('لاتيه', 'المشروبات الساخنة'), 'coffeeMilk');
  assert.equal(pexelsGroupForProduct('إسبريسو', 'المشروبات الساخنة'), 'coffeeBlack');
  // Milk in a juice name still belongs to that juice, not karak.
  assert.equal(pexelsGroupForProduct('فراولة حليب', 'العصائر'), 'strawberryJuice');
  assert.equal(pexelsGroupForProduct('موز حليب', 'العصائر'), 'bananaJuice');
});

test('expanded Pexels types match exactly before generics (2026-12-24)', () => {
  const cases: Array<[string, string, string]> = [
    ['قهوة عربية', 'القهوة', 'arabicCoffee'],
    ['قهوة تركية', 'القهوة', 'turkishCoffee'],
    ['V60', 'القهوة المختصة', 'v60Coffee'],
    ['كيمكس', 'القهوة المختصة', 'chemexCoffee'],
    ['أمريكانو', 'القهوة', 'americano'],
    ['موكا', 'القهوة', 'mocha'],
    ['ماتشا لاتيه', 'القهوة', 'matcha'],
    ['هوت تشوكليت', 'المشروبات الساخنة', 'hotChocolate'],
    ['آيس لاتيه', 'المشروبات الباردة', 'icedCoffee'],
    ['آيس تي خوخ', 'المشروبات الباردة', 'icedTea'],
    ['موهيتو ليمون نعناع', 'العصائر', 'mojito'],
    ['ليمون نعناع', 'العصائر', 'mojito'],
    ['سموذي فراولة', 'العصائر', 'smoothie'],
    ['كنافة نابلسية', 'الحلويات', 'kunafa'],
    ['بسبوسة بالقشطة', 'الحلويات', 'basbousa'],
    ['أم علي', 'الحلويات', 'ummAli'],
    ['تشيز كيك فراولة', 'الحلويات', 'cheesecake'],
    ['براوني', 'الحلويات', 'brownie'],
    ['كوكيز شوكولاتة', 'الحلويات', 'cookies'],
    ['دونات', 'الحلويات', 'donut'],
    ['كرواسون زبدة', 'المخبوزات', 'croissant'],
    ['بان كيك', 'الحلويات', 'pancake'],
    ['وافل', 'الحلويات', 'waffle'],
    ['آيس كريم فانيليا', 'الحلويات', 'iceCream'],
    ['كبسة دجاج', 'الأطباق الرئيسية', 'kabsa'],
    ['مندي لحم', 'الأطباق الرئيسية', 'mandi'],
    ['مظبي دجاج', 'الأطباق الرئيسية', 'lambRice'],
    ['حنيذ', 'الأطباق الرئيسية', 'lambRice'],
    ['جريش', 'الأطباق الشعبية', 'lentilSoup'],
    ['برياني روبيان', 'الأطباق الرئيسية', 'shrimp'],
    ['ريزوتو فطر', 'الباستا', 'risotto'],
    ['ستيك لحم', 'الأطباق الرئيسية', 'steak'],
    ['سلمون مشوي', 'المأكولات البحرية', 'salmon'],
    ['روبيان مقلي', 'المأكولات البحرية', 'shrimp'],
    ['كالاماري', 'المأكولات البحرية', 'calamari'],
    ['سوشي سلمون', 'المأكولات البحرية', 'sushi'],
    ['رامن دجاج', 'الأطباق الآسيوية', 'ramen'],
    ['نودلز خضار', 'الأطباق الآسيوية', 'noodles'],
    ['تاكو لحم', 'الأطباق المكسيكية', 'tacos'],
    ['بوريتو دجاج', 'الأطباق المكسيكية', 'burrito'],
    ['كاساديا جبن', 'الأطباق المكسيكية', 'quesadilla'],
    ['ناتشوز', 'المقبلات', 'nachos'],
    ['فتوش', 'السلطات', 'fattoush'],
    ['تبولة', 'السلطات', 'tabbouleh'],
    ['ورق عنب', 'المقبلات', 'grapeLeaves'],
    ['سمبوسة لحم', 'المقبلات', 'samosa'],
    ['كبة مقلية', 'المقبلات', 'kibbeh'],
    ['متبل باذنجان', 'المقبلات', 'mutabal'],
    ['بابا غنوج', 'المقبلات', 'babaGanoush'],
    ['شوربة عدس', 'الشوربات', 'lentilSoup'],
    ['شكشوكة', 'الفطور', 'shakshuka'],
    ['فول مدمس', 'الفطور', 'foul'],
    ['حمص بالطحينة', 'الفطور', 'hummus'],
    ['بيض مقلي', 'الفطور', 'egg'],
    ['أومليت جبن', 'الفطور', 'omelette'],
    ['توست جبن', 'الفطور', 'toast'],
    ['أفوكادو توست', 'الفطور', 'avocadoToast'],
    ['خبز بر', 'المخبوزات', 'bread'],
    ['جبن حلوم', 'الأجبان', 'cheeseBoard'],
    ['عسل سدر', 'المتجر', 'honey'],
    ['تمر سكري', 'المتجر', 'dates'],
    ['مكسرات مشكلة', 'المتجر', 'nuts'],
    ['شوكولاتة داكنة', 'المتجر', 'chocolate'],
    // Specific old dishes still win over new store generics.
    ['بيتزا جبن سائل', 'البيتزا', 'pizzaCheese'],
    ['فطيرة لبنة بالعسل', 'الفطائر', 'labnehPastry'],
    ['شاورما تست مع الجبن', 'الشاورما', 'shawarma'],
    ['شاي حليب', 'المشروبات الساخنة', 'milkTea'],
  ];
  for (const [name, category, group] of cases) {
    assert.equal(pexelsGroupForProduct(name, category), group, name);
  }
});

test('library has no banned photos and no duplicates inside a group', () => {
  // Visually audited 2026-12-23: person/glove, hands, branded or
  // dirty bottles/glasses, institutional trays, raw meat.
  const banned = [
    '12123662', '31587831', '7880128', '4239023', '1938275',
    '36295545', '6287540', '2874979', '8250192', '8477355',
    '6252722', '6546025', '23531332', '6419622', '6419623',
    '9371719', '12963521', '4519052', '33107437', '15670709',
    '7368043',
  ];
  for (const [group, urls] of Object.entries(PEXELS_LIBRARY)) {
    const ids = urls.map((u) => u.match(/\/photos\/(\d+)\//)?.[1]);
    assert.equal(new Set(ids).size, ids.length, `${group} duplicates`);
    for (const id of ids) assert.ok(!banned.includes(id ?? ''), `${group} banned ${id}`);
  }
});
