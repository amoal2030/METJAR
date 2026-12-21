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
 */

export interface ProductImageResult {
  id: string;
  title: string;
  /** Small preview for the results grid. */
  thumbUrl: string;
  /** Larger version downloaded and saved onto the product. */
  fullUrl: string;
  /** Page describing the image and its license. */
  sourceUrl: string;
  license: string;
  source: 'wikimedia' | 'openverse';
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
  [/قهوة|نسكافيه|كابتشينو|لاتيه|اسبريسو|إسبريسو/, 'coffee'],
  [/شاي|كرك/, 'tea'],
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

/** Candidate queries for a product name, best first, de-duplicated. */
export function imageSearchQueries(productName: string): string[] {
  const name = productName.trim().replace(/\s+/g, ' ');
  if (!name) return [];
  const queries: string[] = [];
  for (const [pattern, english] of FOOD_TERMS) {
    if (pattern.test(name)) {
      queries.push(english);
      break;
    }
  }
  if (!queries.includes(name)) queries.push(name);
  return queries;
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
    extmetadata?: { LicenseShortName?: { value?: string } };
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
 * Search openly licensed images for a product name. Returns [] when
 * the sources answer but find nothing; throws the Arabic failure
 * message when every source is unreachable.
 */
export async function searchProductImages(
  productName: string,
  fetchFn: FetchFn = defaultFetch,
  retryDelayMs = 1500
): Promise<ProductImageResult[]> {
  const queries = imageSearchQueries(productName);
  if (queries.length === 0) return [];
  let answered = false;
  let busySeen = false;

  for (const query of queries) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const res = await fetchFn(wikimediaUrl(query));
        if (!res.ok) break;
        const json = await res.json();
        if (isWikimediaBusy(json)) {
          busySeen = true;
          if (attempt < 2) await sleep(retryDelayMs * (attempt + 1));
          continue;
        }
        answered = true;
        const results = parseWikimediaResults(json);
        if (results.length > 0) return results;
        break;
      } catch {
        break;
      }
    }
  }

  try {
    const res = await fetchFn(openverseUrl(queries[0]));
    if (res.ok) {
      answered = true;
      const results = parseOpenverseResults(await res.json());
      if (results.length > 0) return results;
    }
  } catch {
    // Fall through to the shared failure/empty decision below.
  }

  if (!answered || busySeen) throw new Error(IMAGE_SEARCH_FAILED_MESSAGE);
  return [];
}
