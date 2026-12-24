/**
 * Free product-image search for the org dashboard (2026-12-21).
 *
 * No API key and no paid service: Wikimedia Commons is the primary
 * source (its API answers cross-origin with `origin=*`, verified live
 * from the browser origin, and upload.wikimedia.org serves the images
 * with `Access-Control-Allow-Origin: *`, so a chosen photo can be
 * downloaded and stored through the same compressed-data-URL path as
 * an upload). Openverse is the fallback when Commons is busy or has
 * nothing; its anonymous tier is rate-limited, so it is never the
 * first choice. Both sources only carry openly licensed images, but
 * each photo keeps its own license — the UI shows the license and a
 * link to the source page and tells the store owner to confirm
 * commercial use.
 *
 * Since 2026-12-23 the curated Pexels library
 * (pexelsImageLibrary.ts) is tried first — محمد asked for
 * Pexels-quality results, and its search page cannot be scraped
 * from the browser — with this live search as the fallback for
 * products the library does not cover.
 */

import { pexelsSizedUrl, pexelsUrlsForProduct } from './pexelsImageLibrary';

export interface ProductImageResult {
  id: string;
  title: string;
  /** Source description/categories/tags, used only for relevance ranking. */
  description?: string;
  /** Small preview for the results grid. */
  thumbUrl: string;
  /** Larger version downloaded and saved onto the product. */
  fullUrl: string;
  /** Page describing the image and its license. */
  sourceUrl: string;
  license: string;
  source: 'pexels' | 'wikimedia' | 'openverse';
}

export const IMAGE_SEARCH_FAILED_MESSAGE =
  'تعذر البحث عن الصور الآن؛ تحقق من اتصالك بالإنترنت ثم أعد المحاولة.';

/**
 * Arabic menu words mapped to the English terms Commons actually
 * indexes. Arabic search works for some dishes (بيتزا) and returns
 * nothing for others (بروستد), so a known food word searches in
 * English first and the original text second.
 */
const FOOD_TERMS: Array<[RegExp, string]> = [
  [/بروستد|كرسبي|زنجر/, 'fried chicken'],
  [/بيتزا/, 'pizza'],
  [/برجر/, 'burger'],
  [/شاورما/, 'shawarma'],
  [/باستا|مكرونة|سباغيتي/, 'pasta'],
  [/شاي.*حليب|حليب.*(كرك|عدني|شاي)|كرك|عدني|ماسالا/, 'karak milk tea'],
  [/(نسكافيه|قهوة).*حليب|كابتشينو|لاتيه/, 'cappuccino latte'],
  [/(نسكافيه|قهوة).*سادة|اسبريسو|إسبريسو/, 'black coffee'],
  [/قهوة|نسكافيه/, 'coffee'],
  [/شاي/, 'tea'],
  [/حمص/, 'hummus'],
  [/متبل/, 'baba ghanoush'],
  [/كباب/, 'kebab'],
  [/شيش طاووق/, 'shish tawook'],
  [/مشوي|مشويات|أوصال/, 'grilled meat skewers'],
  [/جمبري|روبيان/, 'shrimp dish'],
  [/سمك|فيليه/, 'fish dish'],
  [/دجاج/, 'chicken dish'],
  [/لحم/, 'meat dish'],
  [/بطاطس/, 'french fries'],
  [/سلطة/, 'salad'],
  [/شوربة/, 'soup'],
  [/رز|أرز|كبسة|بخاري|مضغوط/, 'rice dish'],
  [/فطائر|فطيرة/, 'savory pastry'],
  [/ساندويش|سندويش/, 'sandwich'],
  [/مانجو/, 'mango juice'],
  [/فراولة/, 'strawberry juice'],
  [/أفوكادو/, 'avocado juice'],
  [/ليمون/, 'lemonade'],
  [/برتقال/, 'orange juice'],
  [/تفاح/, 'apple juice'],
  [/موز/, 'banana juice'],
  [/رمان/, 'pomegranate juice'],
  [/حبحب|بطيخ/, 'watermelon juice'],
  [/كيك|حلو|كنافة|بقلاوة/, 'dessert'],
  [/آيس كريم|ايس كريم/, 'ice cream'],
  [/ماء/, 'water bottle'],
  [/بيبسي|كولا|مشروب غازي/, 'cola drink'],
  [/عصير|كوكتيل/, 'fresh juice'],
  [/ثوم/, 'garlic sauce'],
  [/جبن/, 'cheese dish'],
  [/بيض/, 'egg dish'],
  [/خبز/, 'bread'],
];

/**
 * Category context is what disambiguates a bare product name:
 * «طبقات» alone is rock strata, but «عصير طبقات» in the juices
 * category is a layered juice (reported 2026-12-21). Each known
 * category contributes an Arabic query prefix, an English food term,
 * and the English words a relevant result title/description should
 * contain.
 */
interface CategoryTerm {
  pattern: RegExp;
  arabicPrefix: string;
  english: string;
  keywords: string[];
  kind: 'food' | 'drink';
}

const CATEGORY_TERMS: CategoryTerm[] = [
  { pattern: /عصائر|عصير/, arabicPrefix: 'عصير', english: 'juice', keywords: ['juice', 'smoothie', 'drink', 'beverage'], kind: 'drink' },
  { pattern: /مشروبات ساخنة|ساخن/, arabicPrefix: 'مشروب ساخن', english: 'hot drink', keywords: ['coffee', 'tea', 'hot drink', 'cappuccino', 'latte'], kind: 'drink' },
  { pattern: /مشروبات|مشروب/, arabicPrefix: 'مشروب', english: 'drink', keywords: ['drink', 'beverage', 'juice', 'soda', 'cola'], kind: 'drink' },
  { pattern: /بروستد|دجاج مقلي|كرسبي/, arabicPrefix: 'بروستد', english: 'fried chicken', keywords: ['fried chicken', 'chicken', 'broasted'], kind: 'food' },
  { pattern: /مشويات|مشوي|شواية|إيدامات|ايدامات/, arabicPrefix: 'مشويات', english: 'grilled food', keywords: ['grilled', 'grill', 'kebab', 'skewer', 'barbecue', 'bbq'], kind: 'food' },
  { pattern: /شاورما/, arabicPrefix: 'شاورما', english: 'shawarma', keywords: ['shawarma', 'wrap', 'sandwich'], kind: 'food' },
  { pattern: /بيتزا/, arabicPrefix: 'بيتزا', english: 'pizza', keywords: ['pizza'], kind: 'food' },
  { pattern: /باستا|مكرونة|معكرونة/, arabicPrefix: 'باستا', english: 'pasta', keywords: ['pasta', 'spaghetti', 'noodles'], kind: 'food' },
  { pattern: /فطائر|فطيرة|معجنات/, arabicPrefix: 'فطيرة', english: 'savory pastry', keywords: ['pastry', 'pie', 'fatayer', 'manakish'], kind: 'food' },
  { pattern: /ساندويش|سندويش|برجر/, arabicPrefix: 'ساندويش', english: 'sandwich', keywords: ['sandwich', 'burger', 'wrap'], kind: 'food' },
  { pattern: /بطاطس/, arabicPrefix: 'بطاطس', english: 'french fries', keywords: ['french fries', 'fries', 'potato'], kind: 'food' },
  { pattern: /مقبلات|مقبالت|مازة/, arabicPrefix: 'مقبلات', english: 'appetizer', keywords: ['appetizer', 'hummus', 'mezze', 'dip', 'starter'], kind: 'food' },
  { pattern: /حلويات|حلو/, arabicPrefix: 'حلوى', english: 'dessert', keywords: ['dessert', 'cake', 'sweet', 'kunafa', 'baklava'], kind: 'food' },
  { pattern: /سلطات|سلطة/, arabicPrefix: 'سلطة', english: 'salad', keywords: ['salad'], kind: 'food' },
  { pattern: /شوربات|شوربة/, arabicPrefix: 'شوربة', english: 'soup', keywords: ['soup'], kind: 'food' },
  { pattern: /أرز|رز|كبسة/, arabicPrefix: 'رز', english: 'rice dish', keywords: ['rice', 'kabsa', 'biryani'], kind: 'food' },
  { pattern: /وجبات|وجبة/, arabicPrefix: 'وجبة', english: 'meal', keywords: ['meal', 'dish', 'food', 'plate'], kind: 'food' },
  { pattern: /قهوة|كافيه/, arabicPrefix: 'قهوة', english: 'coffee', keywords: ['coffee', 'latte', 'cappuccino', 'espresso'], kind: 'drink' },
];

/** Product modifiers that carry the dish's identity in English. */
const PRODUCT_MODIFIERS: Array<[RegExp, string]> = [
  [/طبقات/, 'layered'],
  [/سبيشل|خاص/, 'special'],
  [/نقانق/, 'sausage'],
  [/فاهيتا/, 'fajita'],
  [/مشكل/, 'mixed'],
  [/صاروخ/, 'large wrap'],
  [/حليب/, 'milk'],
  [/جبن/, 'cheese'],
  [/حراق|حار/, 'spicy'],
  [/عادي/, 'regular'],
  [/دجاج/, 'chicken'],
  [/لحم/, 'meat'],
  [/خضار/, 'vegetable'],
  [/ثوم/, 'garlic'],
  [/عسل/, 'honey'],
  [/زعتر/, 'zaatar'],
  [/بيبروني/, 'pepperoni'],
  [/رانش/, 'ranch'],
  [/باربكيو/, 'barbecue'],
  [/تونا/, 'tuna'],
  [/كوكتيل/, 'cocktail'],
  [/بيبسي/, 'pepsi'],
];

function cleanText(value?: string): string {
  return (value ?? '').trim().replace(/\s+/g, ' ');
}

function categoryTerm(categoryName?: string): CategoryTerm | undefined {
  const category = cleanText(categoryName);
  if (!category) return undefined;
  return CATEGORY_TERMS.find(({ pattern }) => pattern.test(category));
}

function translatedProductTerm(
  productName: string,
  term?: CategoryTerm
): string | undefined {
  const matches = FOOD_TERMS.filter(([pattern]) => pattern.test(productName));
  if (term) {
    // Prefer the term that belongs to the category: «فطيرة فاهيتا
    // الدجاج» is a pastry, not a generic chicken dish.
    const inCategory = matches.find(([, english]) =>
      term.keywords.some((k) => english.includes(k) || k.includes(english))
    );
    if (inCategory) return inCategory[1];
  }
  return matches[0]?.[1];
}

function productModifiers(productName: string, base?: string): string[] {
  const words: string[] = [];
  for (const [pattern, english] of PRODUCT_MODIFIERS) {
    if (!pattern.test(productName)) continue;
    for (const word of english.split(' ')) {
      if (base?.split(' ').includes(word)) continue;
      if (!words.includes(word)) words.push(word);
    }
  }
  return words;
}

/** Join query parts without repeating a word already present. */
function joinQueryParts(parts: Array<string | undefined>): string {
  const words: string[] = [];
  for (const part of parts) {
    for (const word of cleanText(part).split(' ').filter(Boolean)) {
      if (!words.some((w) => w.toLowerCase() === word.toLowerCase())) {
        words.push(word);
      }
    }
  }
  return words.join(' ');
}

/**
 * Candidate queries for a product in its category, best first:
 * category+product in English, category+product in Arabic
 * («عصير طبقات»), translated product + food/drink, and only then
 * the category alone as a last resort. Without a category the old
 * product-only behaviour remains.
 */
export function imageSearchQueries(
  productName: string,
  categoryName?: string
): string[] {
  const name = cleanText(productName);
  if (!name) return [];
  const category = cleanText(categoryName);
  const term = categoryTerm(category);
  const translated = translatedProductTerm(name, term);
  const modifiers = productModifiers(name, translated);
  const queries: string[] = [];
  const push = (query: string) => {
    const cleaned = cleanText(query);
    if (cleaned && !queries.includes(cleaned)) queries.push(cleaned);
  };

  if (term) {
    // English category + product: modifiers lead («layered juice»,
    // «special pizza», «sausage pasta»); a translated product term
    // already containing the category word is not repeated
    // («fried chicken», not «fried chicken chicken»).
    const englishProduct =
      translated ??
      (term.kind === 'drink' && modifiers.includes('layered')
        ? 'layered fruit'
        : modifiers.join(' '));
    push(
      translated &&
        (translated.includes(term.english) || term.english.includes(translated))
        ? joinQueryParts([modifiers.join(' '), translated])
        : joinQueryParts([modifiers.join(' '), englishProduct, term.english])
    );
    // Arabic category + product, exactly as the manager asked:
    // «عصير طبقات» — unless the name already starts with the prefix.
    push(
      name.startsWith(term.arabicPrefix)
        ? name
        : `${term.arabicPrefix} ${name}`
    );
    // Translated product + food/drink.
    if (englishProduct) {
      push(joinQueryParts([modifiers.join(' '), englishProduct, term.kind]));
    }
    // Category alone, last resort.
    push(term.english);
    return queries;
  }

  if (category) {
    // Unknown category: still build the query on it, both languages.
    if (translated) push(joinQueryParts([modifiers.join(' '), translated]));
    push(`${category} ${name}`);
    if (translated) push(joinQueryParts([translated, 'food']));
    push(category);
    return queries;
  }

  if (translated) push(translated);
  push(name);
  return queries;
}

const FOOD_WORDS = [
  'food', 'dish', 'meal', 'plate', 'restaurant', 'cuisine', 'recipe',
  'drink', 'beverage', 'juice', 'smoothie', 'coffee', 'tea', 'pizza',
  'pasta', 'burger', 'sandwich', 'shawarma', 'kebab', 'hummus',
  'salad', 'soup', 'dessert', 'cake', 'pastry', 'fries', 'chicken',
  'grilled', 'fried', 'cheese', 'bread', 'rice', 'cola', 'soda',
];

/** Clearly non-food subjects a bare name can drag in («طبقات» strata). */
const NON_FOOD_WORDS = [
  'rock', 'geology', 'geological', 'strata', 'stratum', 'landscape',
  'mountain', 'cliff', 'canyon', 'desert', 'valley', 'person', 'woman',
  'man ', 'portrait', 'people', 'building', 'street', 'city', 'car',
  'animal', 'dog', 'cat', 'bird', 'flower', 'tree', 'forest', 'beach',
  'sea ', 'ocean', 'river', 'lake', 'sky', 'cloud', 'map', 'flag',
  'logo', 'icon', 'diagram', 'chart', 'poster', 'book', 'museum',
  'child', 'boy', 'girl', 'face', 'vendor', 'machine', 'container',
  'deposit', 'recycling', 'factory', 'processing', 'spacecraft',
  'alcohol', 'beer', 'wine', 'whisky', 'whiskey', 'vodka', 'cocktail',
  'jägermeister', 'liqueur', 'champagne',
  // محمد 2026-12-23: a cartoon salad, branded bottles, and gloved
  // hands reached the storefront. No photo beats a bad photo.
  'cartoon', 'illustration', 'drawing', 'vector', 'clipart', 'emoji',
  'hand', 'hands', 'glove', 'gloves', 'holding', 'bottle', 'label',
  'packaging', 'brand', 'tray', 'canteen', 'cafeteria',
];

/**
 * Rank results by relevance to the product's category and drop the
 * clearly non-food ones when a food alternative exists. A result is
 * only acceptable when its title/description carries a category or
 * food/drink word and no strong non-food signal; opaque filenames
 * are rejected so the next, broader query can do better instead of
 * saving the first blind hit.
 */
export function rankProductImageResults(
  results: ProductImageResult[],
  productName: string,
  categoryName?: string
): ProductImageResult[] {
  const term = categoryTerm(categoryName);
  const translated = translatedProductTerm(productName, term);
  const categoryWords = term?.keywords ?? [];
  const productWords = [
    ...(translated?.split(' ') ?? []),
    ...productModifiers(productName, translated),
  ].filter((w) => w.length > 2 && w !== 'dish');
  // Spelling variants Commons uses for the same dish.
  if (productWords.includes('hummus')) productWords.push('houmous');
  if (productWords.includes('pasta')) productWords.push('spaghetti', 'noodles');
  if (productWords.includes('grilled')) productWords.push('grill');
  if (productWords.includes('layered')) productWords.push('layer', 'layers');
  const arabicWords = `${cleanText(categoryName)} ${cleanText(productName)}`
    .split(' ')
    .filter((w) => w.length > 2);
  const brands = [
    'kfc', "mcdonald", 'chowking', 'pizza express', 'burger king',
    'starbucks', 'subway', 'domino',
  ];

  const scored = results.map((result, index) => {
    const title = ` ${result.title.toLowerCase().replace(/[_-]+/g, ' ')} `;
    const description = ` ${(result.description ?? '').toLowerCase().replace(/[_-]+/g, ' ')} `;
    let score = 0;
    let titleRelevant = false;
    for (const word of categoryWords) {
      if (title.includes(word)) { score += 8; titleRelevant = true; }
      else if (description.includes(word)) score += 3;
    }
    let productInTitle = false;
    let productAnywhere = false;
    for (const word of productWords) {
      if (title.includes(word)) {
        score += 7;
        titleRelevant = true;
        productInTitle = true;
        productAnywhere = true;
      } else if (description.includes(word)) {
        score += 3;
        productAnywhere = true;
      }
    }
    for (const word of FOOD_WORDS) {
      if (title.includes(` ${word}`) || title.includes(`${word} `)) {
        score += 4;
        titleRelevant = true;
        break;
      }
      if (description.includes(word)) { score += 2; break; }
    }
    for (const word of arabicWords) {
      if (title.includes(word)) { score += 7; titleRelevant = true; }
      else if (description.includes(word)) score += 3;
    }
    const nonFoodTitle = NON_FOOD_WORDS.some((word) => title.includes(word));
    for (const word of NON_FOOD_WORDS) {
      if (description.includes(word)) score -= 6;
    }
    const brandedTitle = brands.some(
      (brand) =>
        title.includes(brand) && !productWords.join(' ').includes(brand)
    );
    // A translated product must show itself in the title («ماء» is
    // not a juice vendor, «بيبسي» is not orange juice); a product
    // known only by a modifier («طبقات» layered) may prove itself
    // in the description while the title carries the category.
    const acceptable =
      titleRelevant &&
      !nonFoodTitle &&
      !brandedTitle &&
      score >= 6 &&
      (translated ? productInTitle : productWords.length === 0 || productAnywhere);
    return { result, index, score, acceptable };
  });

  return scored
    .filter(({ acceptable }) => acceptable)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ result }) => result);
}

const IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function stripHtml(value: unknown): string {
  return typeof value === 'string'
    ? value.replace(/<[^>]*>/g, '').trim()
    : '';
}

/** Wikimedia thumb URLs carry their width; ask for a larger rendition. */
export function largerThumbUrl(thumbUrl: string, width = 800): string {
  return thumbUrl.replace(/\/\d+px-/, `/${width}px-`);
}

interface WikimediaPage {
  pageid?: number;
  title?: string;
  index?: number;
  imageinfo?: Array<{
    thumburl?: string;
    url?: string;
    descriptionurl?: string;
    mime?: string;
    extmetadata?: {
      LicenseShortName?: { value?: string };
      ImageDescription?: { value?: string };
      Categories?: { value?: string };
    };
  }>;
}

export function parseWikimediaResults(json: unknown): ProductImageResult[] {
  const pages = (json as { query?: { pages?: Record<string, WikimediaPage> } })
    ?.query?.pages;
  if (!pages) return [];
  return Object.values(pages)
    .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
    .flatMap((page) => {
      const info = page.imageinfo?.[0];
      if (!info?.thumburl || !info.url) return [];
      if (info.mime && !IMAGE_MIMES.has(info.mime)) return [];
      const title = (page.title ?? '')
        .replace(/^File:/i, '')
        .replace(/\.(jpe?g|png|webp)$/i, '')
        .replace(/_/g, ' ')
        .trim();
      return [
        {
          id: `wikimedia-${page.pageid ?? info.url}`,
          title: title || 'صورة',
          description: [
            stripHtml(info.extmetadata?.ImageDescription?.value),
            stripHtml(info.extmetadata?.Categories?.value).replace(/\|/g, ' '),
          ]
            .filter(Boolean)
            .join(' '),
          thumbUrl: info.thumburl,
          // iiurlwidth=800 below makes thumburl itself the large,
          // valid rendition (rewriting its width by hand 400s).
          fullUrl: info.thumburl,
          sourceUrl: info.descriptionurl ?? info.url,
          license: stripHtml(info.extmetadata?.LicenseShortName?.value),
          source: 'wikimedia' as const,
        },
      ];
    });
}

interface OpenverseItem {
  id?: string;
  title?: string;
  url?: string;
  thumbnail?: string;
  foreign_landing_url?: string;
  license?: string;
  license_version?: string;
  mature?: boolean;
  filetype?: string;
  tags?: Array<{ name?: string }>;
}

export function parseOpenverseResults(json: unknown): ProductImageResult[] {
  const results = (json as { results?: OpenverseItem[] })?.results;
  if (!Array.isArray(results)) return [];
  return results.flatMap((item) => {
    if (!item.url || item.mature) return [];
    if (item.filetype && !['jpg', 'jpeg', 'png', 'webp'].includes(item.filetype)) {
      return [];
    }
    const license = [item.license?.toUpperCase(), item.license_version]
      .filter(Boolean)
      .join(' ');
    return [
      {
        id: `openverse-${item.id ?? item.url}`,
        title: item.title?.trim() || 'صورة',
        description: (item.tags ?? [])
          .map((tag) => tag.name ?? '')
          .filter(Boolean)
          .join(' '),
        thumbUrl: item.thumbnail ?? item.url,
        fullUrl: item.url,
        sourceUrl: item.foreign_landing_url ?? item.url,
        license: license ? `CC ${license}` : '',
        source: 'openverse' as const,
      },
    ];
  });
}

type FetchFn = (url: string) => Promise<{
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}>;

const defaultFetch: FetchFn = (url) => fetch(url);

function wikimediaUrl(query: string): string {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    origin: '*',
    generator: 'search',
    gsrsearch: `${query} filetype:bitmap`,
    gsrnamespace: '6',
    gsrlimit: '24',
    prop: 'imageinfo',
    iiprop: 'url|extmetadata|mime',
    iiurlwidth: '800',
  });
  return `https://commons.wikimedia.org/w/api.php?${params}`;
}

function openverseUrl(query: string): string {
  const params = new URLSearchParams({
    q: query,
    page_size: '24',
    license_type: 'commercial',
    mature: 'false',
  });
  return `https://api.openverse.org/v1/images/?${params}`;
}

/**
 * Commons answers "search too busy" under load; that is a retryable
 * error payload, not an empty result.
 */
function isWikimediaBusy(json: unknown): boolean {
  const code = (json as { error?: { code?: string } })?.error?.code;
  return typeof code === 'string' && code.includes('too-busy');
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Search openly licensed images for a product in its category.
 * Queries run best-first (category+product before category alone)
 * and each batch is relevance-ranked: a batch with no acceptable
 * food/drink result does not stop the search, the next query runs.
 * Returns [] when the sources answer but nothing relevant is found;
 * throws the Arabic failure message when every source is unreachable
 * or Commons stayed busy throughout.
 */
export async function searchProductImagesFallback(
  productName: string,
  categoryName?: string | FetchFn,
  fetchFn: FetchFn | number = defaultFetch,
  retryDelayMs = 1500
): Promise<ProductImageResult[]> {
  // Back-compat: searchProductImages(name, fetchFn, delay).
  if (typeof categoryName === 'function') {
    retryDelayMs = typeof fetchFn === 'number' ? fetchFn : retryDelayMs;
    fetchFn = categoryName;
    categoryName = undefined;
  }
  const queries = imageSearchQueries(productName, categoryName);
  if (queries.length === 0) return [];
  let answered = false;
  let busySeen = false;

  for (const query of queries) {
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await (fetchFn as FetchFn)(wikimediaUrl(query));
        if (!res.ok) break;
        const json = await res.json();
        if (isWikimediaBusy(json)) {
          busySeen = true;
          if (attempt < 1) await sleep(retryDelayMs * (attempt + 1));
          continue;
        }
        answered = true;
        const ranked = rankProductImageResults(
          parseWikimediaResults(json),
          productName,
          categoryName
        );
        if (ranked.length > 0) return ranked;
        break;
      } catch {
        break;
      }
    }
  }

  // Commons busy throughout: one last patient retry of the best
  // query instead of hammering every query while it is overloaded.
  if (busySeen && !answered) {
    await sleep(retryDelayMs * 4);
    try {
      const res = await (fetchFn as FetchFn)(wikimediaUrl(queries[0]));
      if (res.ok) {
        const json = await res.json();
        if (!isWikimediaBusy(json)) {
          answered = true;
          const ranked = rankProductImageResults(
            parseWikimediaResults(json),
            productName,
            categoryName
          );
          if (ranked.length > 0) return ranked;
        }
      }
    } catch {
      // Fall through to Openverse / failure below.
    }
  }

  // Openverse fallback on the two most specific queries.
  for (const query of queries.slice(0, 2)) {
    try {
      const res = await (fetchFn as FetchFn)(openverseUrl(query));
      if (!res.ok) continue;
      answered = true;
      const ranked = rankProductImageResults(
        parseOpenverseResults(await res.json()),
        productName,
        categoryName
      );
      if (ranked.length > 0) return ranked;
    } catch {
      // Fall through to the shared failure/empty decision below.
    }
  }

  if (!answered) throw new Error(IMAGE_SEARCH_FAILED_MESSAGE);
  return [];
}

/**
 * A product needs an automatic photo when it has none — or when its
 * photo is an embedded data URL. Embedded photos (up to 500k chars
 * each, 188 products) inflate every catalog read into many Firestore
 * read units and exhausted the daily quota twice (2026-12-23/24);
 * automatic photos are now saved as lightweight source URLs, so the
 * default scope must also replace embedded ones.
 */
export function productImageNeedsReplacement(
  imageDataUrl: string | null | undefined
): boolean {
  return !imageDataUrl || imageDataUrl.startsWith('data:');
}

/**
 * Automatic product photo: curated Pexels library first (verified
 * real images.pexels.com URLs, rotated per product), live openly
 * licensed search only for products the library does not cover.
 * When every Pexels candidate fails to download, the modal calls
 * searchProductImagesFallback directly.
 */
export async function searchProductImages(
  productName: string,
  categoryName?: string | FetchFn,
  fetchFn: FetchFn | number = defaultFetch,
  retryDelayMs = 1500
): Promise<ProductImageResult[]> {
  if (typeof categoryName !== 'function') {
    const urls = pexelsUrlsForProduct(productName, categoryName);
    if (urls.length > 0) {
      return urls.map((url) => {
        const id = url.match(/\/photos\/(\d+)\//)?.[1] ?? url;
        return {
          id: `pexels-${id}`,
          title: productName,
          description: categoryName ?? '',
          thumbUrl: pexelsSizedUrl(url, 400),
          fullUrl: pexelsSizedUrl(url, 800),
          sourceUrl: `https://www.pexels.com/photo/${id}/`,
          license: 'Pexels License',
          source: 'pexels' as const,
        };
      });
    }
  }
  return searchProductImagesFallback(
    productName,
    categoryName as string | FetchFn,
    fetchFn,
    retryDelayMs
  );
}
