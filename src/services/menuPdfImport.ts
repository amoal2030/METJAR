/**
 * Menu PDF import: in-browser text extraction (pdfjs-dist, lazily loaded)
 * plus a pure, unit-tested parser that turns extracted menu lines into
 * categories and products. No server, no paid service, no API keys: the
 * file never leaves the manager's browser. Scanned/image-only PDFs have
 * no text layer and cannot be imported yet (no OCR in this version).
 */

export interface MenuTextLine {
  text: string;
  /** Dominant font size on the line, when extraction could measure it. */
  fontSize?: number;
}

export interface ParsedMenuItem {
  /** Stable row key for the preview UI. */
  key: string;
  categoryName: string;
  name: string;
  description: string;
  /** Null when the menu line carried no price: the manager must fill it. */
  price: number | null;
  /** All size prices when the line listed several (e.g. 15 / 20 / 30),
   *  ascending; price is the smallest (the base price). */
  sizePrices?: number[];
  /** Zero price or a degenerate name: flagged and excluded by default. */
  suspect?: boolean;
}

export interface ParsedMenu {
  /** Category names in menu order (only those that hold at least one item). */
  categoryNames: string[];
  items: ParsedMenuItem[];
  /** Section notes that are not products (e.g. a free-gift offer line),
   *  keyed by category name; also attached to the section's first item. */
  categoryNotes?: Record<string, string>;
}

export const MAX_MENU_PDF_BYTES = 15 * 1024 * 1024;
export const MAX_MENU_PDF_PAGES = 60;
/** Below this many extracted characters a PDF is treated as image-only. */
export const MIN_MENU_TEXT_CHARS = 40;

export class MenuPdfError extends Error {
  readonly code: 'too_large' | 'too_many_pages' | 'no_text' | 'invalid' | 'password';
  constructor(code: MenuPdfError['code'], message: string) {
    super(message);
    this.code = code;
  }
}

// ---------------------------------------------------------------- digits

const ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const EASTERN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** Converts Arabic-Indic / Eastern Arabic digits and separators to ASCII. */
export function normalizeMenuDigits(input: string): string {
  return input
    .replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(EASTERN_DIGITS.indexOf(d)))
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');
}

const MENU_WORD_LEXICON = [
  'الفرسان','بروستد','مشوار','باستا','بيتزا','نقانق','سبيشل','مشوي','مشكل','منيو','برجر','شاورما','دجاج','لحوم','سمك','روبيان','سلطة','شوربة','عصير','قهوة','حلويات','مقبلات','مشروبات','مشويات','سندويش','وجبات','فطور','إفطار','ماء','خبز','جبن','بطاطس','أرز','رز',
].sort((a,b)=>b.length-a.length);

function segmentMergedArabic(word: string): string {
  // Split a merged run back into known menu words when it fully covers.
  const parts: string[] = []; let rest = word;
  while (rest.length > 0) {
    const hit = MENU_WORD_LEXICON.find((w) => rest.startsWith(w) && rest.length > w.length);
    if (!hit) return word;
    parts.push(hit); rest = rest.slice(hit.length);
    if (MENU_WORD_LEXICON.includes(rest)) { parts.push(rest); return parts.join(' '); }
  }
  return parts.length > 1 ? parts.join(' ') : word;
}

const SHORT_ARABIC_WORDS = new Set(['في','من','مع','أو','او','لا','ما','هو','هي','إلى','الى','على','عن','بعد','قبل','بدون','حار','بارد','كبير','صغير','وسط']);

/**
 * Normalizes extracted menu text: NFKC folds Arabic Presentation Forms
 * (ﺑ ﺎ ﺳ ﺗ ﺎ) to ordinary letters, tatweel/diacritics are dropped, and
 * letter-spaced Arabic words (ب ا س ت ا) are merged back into words
 * without breaking genuine short words.
 */
export function normalizeMenuText(input: string): string {
  const folded = normalizeMenuDigits(input.normalize('NFKC'))
    .replace(/[\u064B-\u0652\u0640]/g, '')
    .replace(/ی/g, 'ي').replace(/ک/g, 'ك').replace(/ۀ/g, 'ة').replace(/ھ/g, 'ه')
    // RTL extraction flips parentheses: ")4 قطع(" / ")12(" / ")Hot Drinks("
    .replace(/\)\s*((?:\d|[A-Za-z])[^()،,;]{0,30}?|[^()،,;]{0,30}?(?:\/|حسب)[^()،,;]{0,20}?)\s*\(/g, '($1)')
    .replace(/\s+/g, ' ').trim();
  const tokens = folded.split(' ');
  const out: string[] = [];
  let i = 0;
  const isSingleArabic = (t: string) => /^[\u0600-\u06FF]$/.test(t);
  while (i < tokens.length) {
    if (isSingleArabic(tokens[i])) {
      let j = i;
      while (j < tokens.length && isSingleArabic(tokens[j])) j++;
      const run = tokens.slice(i, j);
      // A 2-letter non-word right after the run is its continuation
      // (م ش + وي = مشوي, ب + رو + س ت د = بروستد).
      const next = tokens[j];
      const continuation = next && /^[\u0600-\u06FF]{2,3}$/.test(next) && !SHORT_ARABIC_WORDS.has(next) && (run.length + next.length) <= 8;
      if (run.length >= 3 || continuation) {
        let merged = run.join('');
        if (continuation) { merged += next; j++; }
        // Continue absorbing single letters after a continuation.
        while (j < tokens.length && isSingleArabic(tokens[j])) { merged += tokens[j]; j++; }
        out.push(segmentMergedArabic(merged));
        i = j; continue;
      }
    }
    out.push(tokens[i]); i++;
  }
  return out.join(' ').replace(/\s+/g, ' ').trim();
}

/** Comparison key for duplicate detection (name + category). */
export function menuNameKey(value: string): string {
  return normalizeMenuDigits(value)
    .toLowerCase()
    .replace(/[\u064B-\u0652\u0640]/g, '') // diacritics + tatweel
    .replace(/[إأآ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

// ---------------------------------------------------------------- prices

const CURRENCY = String.raw`(?:ر\.?\s?س\.?|ريال(?:اً|ات)?|SAR|SR|USD|\$)`;
const NUMBER = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d{1,2})?|\d+(?:\.\d{1,2})?`;
// Price with an explicit currency, either side of the number.
const CURRENCY_PRICE_RE = new RegExp(
  String.raw`(?:(${CURRENCY})\s*(${NUMBER})|(${NUMBER})\s*(${CURRENCY}))`,
  'gi'
);
// Bare trailing/leading number used as a price when no currency is present.
const BARE_PRICE_RE = new RegExp(String.raw`(?:^|\s)(${NUMBER})(?:\s|$)`, 'g');

interface PriceMatch {
  price: number;
  start: number;
  end: number;
  hasCurrency: boolean;
  sizePrices?: number[];
  calories?: number;
}

function toPrice(raw: string): number {
  return Number(raw.replace(/,/g, ''));
}

function plausiblePrice(price: number, hasCurrency: boolean): boolean {
  if (!Number.isFinite(price) || price < 0 || price > 100_000) return false;
  // A bare 4-digit number in year range is almost never a menu price.
  if (!hasCurrency && Number.isInteger(price) && price >= 1900 && price <= 2100) return false;
  return true;
}

/**
 * Finds the price on a normalized line. Currency-tagged prices win; among
 * several (size variants) the first is used and the rest stay in the name
 * for the manager to see in preview. Without currency, only a number at
 * the very start or end of the line counts (menu layout), never a number
 * buried in the middle (weights, counts, phone fragments).
 */
const SIZE_LIST_RE = new RegExp(
  String.raw`(${NUMBER}(?:\\s*\\/\\s*${NUMBER}){1,3})(?:\\s*(${CURRENCY}))?`,
  'g'
);

function findPrice(line: string): PriceMatch | null {
  // 1) Size price list "30 / 20 / 15" (often followed by a calorie count
  //    like 256/664 which must never become the price).
  SIZE_LIST_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = SIZE_LIST_RE.exec(line)) !== null) {
    const prices = m[1].split('/').map((x) => toPrice(x.trim())).filter((x) => x > 0 && x <= 1000);
    if (prices.length >= 2) {
      const sorted = [...prices].sort((a, b) => a - b);
      let end = m.index + m[0].length;
      let calories: number | undefined;
      // A separate trailing number after a slash size list is the
      // calorie column, whatever its magnitude (89, 43, 664...).
      const tail = line.slice(end).match(/^\s+(\d{1,5})\s*$/);
      if (tail) {
        calories = Number(tail[1]);
        end = line.length;
      }
      return { price: sorted[0], start: m.index, end, hasCurrency: !!m[2], sizePrices: sorted, calories };
    }
  }
  // 2) Currency-tagged price.
  CURRENCY_PRICE_RE.lastIndex = 0;
  while ((m = CURRENCY_PRICE_RE.exec(line)) !== null) {
    const price = toPrice(m[2] ?? m[3]);
    if (plausiblePrice(price, true)) {
      return { price, start: m.index, end: m.index + m[0].length, hasCurrency: true };
    }
  }
  // 3) Bare numbers at a line edge. Several in a row are size prices;
  //    a large trailing number after a plausible price is calories
  //    ("مشوي مشكل 34 433"); a lone large bare number is calories/weight,
  //    never a price.
  BARE_PRICE_RE.lastIndex = 0;
  const bare: PriceMatch[] = [];
  while ((m = BARE_PRICE_RE.exec(line)) !== null) {
    const price = toPrice(m[1]);
    const start = m.index + m[0].indexOf(m[1]);
    bare.push({ price, start, end: start + m[1].length, hasCurrency: false });
    BARE_PRICE_RE.lastIndex = m.index + 1;
  }
  const edge = bare.filter(
    (b) =>
      line.slice(0, b.start).replace(/[\s.\-–—_:|•·*]+/g, '') === '' ||
      line.slice(b.end).replace(/[\s.\-–—_:|•·*()]+/g, '') === ''
  );
  if (edge.length === 0) return null;
  // Consecutive edge numbers at the end of the line.
  const tailSeq: PriceMatch[] = [];
  for (let k = bare.length - 1; k >= 0; k--) {
    const b = bare[k];
    const after = line.slice(b.end, tailSeq[0]?.start ?? line.length);
    if (!/^[\s\/]*$/.test(after)) break;
    tailSeq.unshift(b);
  }
  if (tailSeq.length >= 2) {
    const nums = tailSeq.map((b) => b.price);
    const last = nums[nums.length - 1];
    const rest = nums.slice(0, -1);
    if (last > 250 && rest.every((x) => x > 0 && x <= 250)) {
      const sorted = [...rest].sort((a, b) => a - b);
      return {
        price: sorted[0], start: tailSeq[0].start, end: line.length, hasCurrency: false,
        sizePrices: rest.length > 1 ? sorted : undefined, calories: last,
      };
    }
    // "ماء 1 0" / "صحن ثوم 6 95" / "عصير ربيع 2 135": a lone price
    // followed by a much larger (or zero) number is price + calories,
    // not two sizes. Descending pairs (125 65 kilo/half) stay sizes.
    if (
      nums.length === 2 &&
      nums[0] > 0 &&
      (last === 0 || (last >= 80 && nums[0] <= 60 && last > nums[0]))
    ) {
      return {
        price: nums[0], start: tailSeq[0].start, end: line.length, hasCurrency: false,
        calories: last,
      };
    }
    if (nums.every((x) => x > 0 && x <= 250)) {
      const sorted = [...nums].sort((a, b) => a - b);
      return { price: sorted[0], start: tailSeq[0].start, end: line.length, hasCurrency: false, sizePrices: sorted };
    }
  }
  const single = edge[edge.length - 1];
  if (!plausiblePrice(single.price, false) || single.price > 250) return null;
  return single;
}

// ---------------------------------------------------------------- noise

const NOISE_PATTERNS: RegExp[] = [
  /^(?:صفحة|page)\s*\d+$/i,
  /\bpage\s*\d+\s*(?:of|\/)\s*\d*/i,
  /صفحة\s*\d+\s*(?:من|\/)\s*\d*/,
  /^(?:منيو|قائمة)\s+.+/i,
  /^[-–—\s]*\d{1,3}[-–—\s]*$/, // bare page number
  /(?:www\.|https?:\/\/|@[\w.-]+\.(?:com|net|sa|co))/i,
  /(?:هاتف|جوال|واتساب|للطلب|للحجز|hotline|tel\.?|phone|whatsapp|call us)/i,
  /(?:تشمل الضريبة|شامل(?:ة)? الضريبة|شاملة? قيمة|prices? (?:include|are subject)|vat|tax included)/i,
  /(?:ساعات العمل|أوقات العمل|opening hours|working hours|يومياً من|daily from)/i,
  /^(?:قائمة الطعام|المنيو|menu|our menu|قائمتنا)$/i,
  /\b\d{2,4}[-/]\d{1,2}[-/]\d{1,4}\b/, // dates
  /(?:منذ|تأسس|since|est\.?)\s*(?:19|20)\d{2}/i, // "since 2019" footers
  /(?:\+?\d[\s-]?){9,}\d/, // phone-like digit runs
];

function isNoise(line: string): boolean {
  return NOISE_PATTERNS.some((re) => re.test(line));
}

// -------------------------------------------------------------- headings

const HEADING_KEYWORDS = [
  // Arabic section names commonly printed on menus
  'مقبلات', 'سلطات', 'شوربات', 'شوربة', 'أطباق رئيسية', 'الأطباق الرئيسية', 'أطباق', 'مشويات',
  'مشروبات', 'عصائر', 'قهوة', 'شاي', 'حلويات', 'فطور', 'إفطار', 'سندويشات', 'ساندويتش',
  'برجر', 'بيتزا', 'باستا', 'مكرونة', 'أرز', 'رز', 'دجاج', 'لحوم', 'مأكولات بحرية', 'بحري',
  'إضافات', 'أطباق جانبية', 'وجبات', 'من الفرن', 'مخبوزات', 'معجنات', 'فطائر',
  'آيس كريم', 'ايس كريم', 'سموذي', 'ميلك شيك', 'كوكتيل', 'موهيتو', 'باردة', 'ساخنة',
  'الأكثر مبيعاً', 'الأكثر طلباً', 'عروض', 'جديد', 'صوصات', 'خيارات', 'بروستد', 'وجبات عائلية', 'وجبات فردية', 'أطباق الفرن', 'من الشواية', 'راب', 'تاكو', 'نودلز', 'سوشي', 'ستيك', 'أطباق الأطفال', 'وجبات الأطفال', 'إضافات جانبية', 'مشروبات غازية', 'مياه', 'عصائر طبيعية',
  // English
  'appetizers', 'starters', 'salads', 'soups', 'mains', 'main courses', 'main dishes', 'grills',
  'drinks', 'beverages', 'juices', 'coffee', 'tea', 'desserts', 'breakfast', 'sandwiches',
  'burgers', 'pizza', 'pasta', 'rice', 'chicken', 'seafood', 'sides', 'extras', 'add-ons',
  'bakery', 'pastries', 'ice cream', 'smoothies', 'milkshakes', 'cocktails', 'cold', 'hot',
  'best sellers', 'most popular', 'offers', 'new', 'shawarma', 'steaks', 'sushi', 'noodles',
  'tacos', 'fries', 'sauces', 'kids', 'kids menu', 'chef specials', 'specials',
];

/** Heading comparison key: also strips the Arabic definite article ال. */
function headingKey(value: string): string {
  return menuNameKey(value)
    .split(' ')
    .map((w) => (w.startsWith('ال') && w.length > 3 ? w.slice(2) : w))
    .join(' ');
}

function isHeadingKeyword(line: string): boolean {
  const key = headingKey(line);
  if (!key) return false;
  return HEADING_KEYWORDS.some((kw) => {
    const kwKey = headingKey(kw);
    return key === kwKey || key.startsWith(`${kwKey} `) || key.endsWith(` ${kwKey}`);
  });
}

function wordCount(line: string): number {
  return line.split(/\s+/).filter(Boolean).length;
}

function looksLikeHeading(
  line: string,
  fontSize: number | undefined,
  medianFont: number | null
): boolean {
  const clean = line.replace(/^[-–—=*•·\s]+|[-–—=*•·\s]+$/g, '').trim();
  if (!clean || clean.length > 60 || wordCount(clean) > 6) return false;
  if (/[.!؟?،,;]$/.test(clean)) return false; // sentence, not a heading
  if (isHeadingKeyword(clean)) return true;
  if (line.trim().endsWith(':') || line.trim().endsWith('：')) return true;
  // Decorated heading: === المشروبات === / --- Drinks ---
  if (/^[-–—=*_]{2,}/.test(line.trim()) || /[-–—=*_]{2,}$/.test(line.trim())) return true;
  // ALL-CAPS English heading
  const letters = clean.replace(/[^A-Za-z]/g, '');
  if (letters.length >= 3 && letters === letters.toUpperCase() && wordCount(clean) <= 3) return true;
  // Visibly larger type than the menu body (section titles are ~1.37x;
  // a slightly larger store-name subtitle must not become a category)
  if (fontSize && medianFont && fontSize > medianFont * 1.25) return true;
  return false;
}

function cleanName(raw: string): string {
  return raw
    .replace(/^[•·*\-–—\d]+[.)]?\s+/, '') // bullet / numbering
    .replace(/[\s.\-–—_:|•·*]+$/g, '')
    .replace(/^[\s.\-–—_:|•·*]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ---------------------------------------------------------------- parser

/**
 * Parses extracted menu lines into categories + items. Pure: same input,
 * same output. Lines may be plain strings (tests, simple sources) or carry
 * a font size (PDF extraction) which helps heading detection.
 */
/** "1. المشروبات الساخنة (Hot Drinks)" -> "المشروبات الساخنة" */
function cleanCategoryName(raw: string): string {
  return cleanName(
    raw
      .replace(/^\d{1,2}\s*[.)]\s*/, '')
      .replace(/\([A-Za-z][^)]*\)/g, '')
      .replace(/[:：]\s*$/, '')
  );
}

interface TableContext {
  calories: boolean;
  kilo: boolean;
}

/**
 * Table column-header row ("الصنف السعر السعرات الحرارية",
 * "الصنف صغير وسط كبير", "الصنف 1 كيلو (16 سيخ) 1/2 كيلو (8 أسياخ)").
 * Never a product; it tells the parser how to read the rows below it,
 * above all that the trailing number is calories, not a size price.
 */
function tableContextOf(line: string): TableContext | null {
  const isHeader =
    /(?:الصنف|item)/i.test(line) &&
    /(?:السعر|السعرات|صغير|كيلو|price|calories)/i.test(line);
  if (!isHeader) return null;
  return {
    calories: /(?:السعرات|calories)/i.test(line),
    kilo: /كيلو/.test(line),
  };
}

function isSuspectItem(name: string, price: number | null): boolean {
  const letters = name.replace(/[^\p{L}]/gu, '');
  return price === 0 || letters.length < 2;
}

export function parseMenuLines(input: Array<string | MenuTextLine>): ParsedMenu {
  const rawLines: MenuTextLine[] = input.map((l) =>
    typeof l === 'string' ? { text: l } : l
  );
  const normalized = rawLines
    .map((l) => ({ text: normalizeMenuText(l.text), fontSize: l.fontSize }))
    .filter((l) => l.text.length > 0 && !isNoise(l.text));
  // Repeated page headers/footers (store name / menu title on every page):
  // a short line repeated 3+ times with no price is furniture, not food.
  const freq = new Map<string, number>();
  for (const l of normalized) freq.set(menuNameKey(l.text), (freq.get(menuNameKey(l.text)) ?? 0) + 1);
  const lines = normalized.filter((l) => {
    const repeated = (freq.get(menuNameKey(l.text)) ?? 0) >= 3;
    // Table column headers repeat on every page by design and carry
    // the calories/size context — never furniture.
    if (tableContextOf(l.text)) return true;
    return !(repeated && wordCount(l.text) <= 8 && !findPrice(l.text));
  });

  const sizes = lines.map((l) => l.fontSize).filter((s): s is number => !!s && s > 0).sort((a, b) => a - b);
  const medianFont = sizes.length >= 4 ? sizes[Math.floor(sizes.length / 2)] : null;

  const hasArabic = lines.some((l) => /[\u0600-\u06FF]/.test(l.text));
  const defaultCategory = hasArabic ? 'بدون تصنيف' : 'Uncategorized';

  const items: ParsedMenuItem[] = [];
  const categoryOrder: string[] = [];
  const categoryNotes: Record<string, string> = {};
  let currentCategory: string | null = null;
  let lastItem: ParsedMenuItem | null = null;
  let seenAnyLine = false;
  let table: TableContext | null = null;
  let pendingNote: string | null = null;
  // Prose list state: "فطائر بسعر 7 / 5 ريال: ..." may wrap to the
  // next line; parenthetical lists may wrap mid-item ("... رول" /
  // "سمك (12) ...").
  let proseSizes: number[] | null = null;
  let proseCarry = '';
  let proseParenActive = false;

  const ensureCategory = (name: string) => {
    if (!categoryOrder.includes(name)) categoryOrder.push(name);
  };
  const category = () => {
    if (!currentCategory) {
      currentCategory = defaultCategory;
      ensureCategory(currentCategory);
    }
    return currentCategory;
  };
  const pushItem = (item: Omit<ParsedMenuItem, 'key' | 'categoryName'>) => {
    const cat = category();
    let description = item.description;
    if (pendingNote) {
      categoryNotes[cat] = pendingNote;
      description = [pendingNote, description].filter(Boolean).join(' — ');
      pendingNote = null;
    }
    lastItem = { ...item, description, key: `item-${items.length}`, categoryName: cat };
    items.push(lastItem);
    return lastItem;
  };
  const startCategory = (name: string) => {
    currentCategory = name;
    ensureCategory(name);
    lastItem = null;
    table = null;
    proseSizes = null;
    proseCarry = '';
    proseParenActive = false;
  };

  for (let i = 0; i < lines.length; i++) {
    const { text: line, fontSize } = lines[i];
    seenAnyLine = true;

    // Table column headers set context, never become products. A
    // repeated header after a page break keeps the same section.
    const ctx = tableContextOf(line);
    if (ctx) {
      table = ctx;
      continue;
    }

    // Numbered section heading: "1. المشروبات الساخنة (Hot Drinks)".
    // Its trailing number must never be read as a price.
    const numbered = line.match(/^(\d{1,2})\s*[.)]\s*(.+)$/);
    if (
      numbered &&
      wordCount(numbered[2]) <= 7 &&
      (isHeadingKeyword(cleanCategoryName(line)) ||
        (fontSize && medianFont && fontSize > medianFont * 1.25) ||
        /[؀-ۿ]/.test(numbered[2]))
    ) {
      startCategory(cleanCategoryName(line));
      continue;
    }

    // Free-gift / offer note inside a section: a description, not a
    // product ("عرض مجاني مع كل طلب: تحصل مجاناً على سيخ فلفل + ...").
    if (/(?:عرض مجاني|مجاني مع كل طلب|هدية مع كل طلب)/.test(line)) {
      pendingNote = cleanName(line.replace(/[.\s]+$/, ''));
      continue;
    }

    // Prose pies: "فطائر بسعر 8 / 5 ريال: فاهيتا الدجاج، جبن نقانق، ..."
    // Each listed pie gets both prices as size options.
    const pies = line.match(/^فطائر بسعر\s*([\d][\d\s/]*?)\s*(?:ريال|ر\.س)?\s*[:：]\s*(.+)$/);
    if (pies) {
      const sizes = pies[1].split('/').map((x) => Number(x.trim())).filter((x) => x > 0).sort((a, b) => a - b);
      proseSizes = /[،,]\s*$/.test(line) ? sizes : null;
      for (const raw of pies[2].split(/[،,]/)) {
        const name = cleanName(raw.replace(/[.\s]+$/, ''));
        if (name.length < 2) continue;
        pushItem({
          name: /^(?:فطيرة|فطائر)\s/.test(name) ? name : `فطيرة ${name}`,
          description: `أسعار الأحجام: ${sizes.join(' / ')}`,
          price: sizes[0],
          sizePrices: sizes.length > 1 ? sizes : undefined,
          suspect: false,
        });
      }
      continue;
    }
    // Wrapped continuation of the prose pies list (no label, commas).
    if (proseSizes && /[،,]/.test(line) && !/[:：]/.test(line)) {
      const sizes = proseSizes;
      if (!/[،,]\s*$/.test(line)) proseSizes = null;
      for (const raw of line.split(/[،,]/)) {
        const name = cleanName(raw.replace(/[.\s]+$/, ''));
        if (name.length < 2) continue;
        pushItem({
          name: /^(?:فطيرة|فطائر)\s/.test(name) ? name : `فطيرة ${name}`,
          description: `أسعار الأحجام: ${sizes.join(' / ')}`,
          price: sizes[0],
          sizePrices: sizes.length > 1 ? sizes : undefined,
          suspect: false,
        });
      }
      continue;
    }
    proseSizes = null;

    // Pipe-separated priced segments:
    // "فطائر مشكل صغير: 30 ريال | فطائر مشكل كبير: 55 ريال."
    if (line.includes('|') && (line.match(/\d/g) ?? []).length >= 2) {
      let handled = false;
      for (const segment of line.split('|')) {
        const seg = segment.match(/^\s*(.+?)\s*[:：]?\s*(\d+(?:\.\d+)?)\s*(?:ريال|ر\.س)?\.?\s*$/);
        if (!seg) continue;
        handled = true;
        pushItem({
          name: cleanName(seg[1]),
          description: '',
          price: Number(seg[2]),
          suspect: isSuspectItem(seg[1], Number(seg[2])),
        });
      }
      if (handled) continue;
    }

    // Parenthetical prose lists: "المقبلات: حمص (7)، متبل (7)، ..."
    // (also wrapped lines, and a label-less continuation). Item names
    // may contain slashes ("برجر دجاج/لحم عادي (7)").
    const parenItems = [...line.matchAll(/([^()،,]+?)\s*\((\d+(?:\.\d+)?)\)/g)];
    const hasLabel = /^[^:：()]{2,40}[:：]/.test(line);
    if (
      parenItems.length >= 2 ||
      (parenItems.length === 1 && (hasLabel || proseCarry || proseParenActive))
    ) {
      parenItems.forEach((m, idx) => {
        let name = m[1];
        if (idx === 0) {
          if (hasLabel) name = name.slice(name.indexOf(':') >= 0 ? name.indexOf(':') + 1 : name.indexOf('：') + 1);
          if (proseCarry) name = `${proseCarry} ${name}`;
        }
        name = cleanName(name.replace(/[.\s]+$/, ''));
        if (name.length < 2) return;
        pushItem({
          name,
          description: '',
          price: Number(m[2]),
          suspect: isSuspectItem(name, Number(m[2])),
        });
      });
      // A trailing fragment after the last priced item wraps to the
      // next line ("... رول روبيان (12)، رول" / "سمك (12) ...").
      const tail = line.slice((parenItems[parenItems.length - 1].index ?? 0) + parenItems[parenItems.length - 1][0].length);
      const carry = cleanName(tail.replace(/^[،,\s]+|[،,.\s]+$/g, ''));
      proseCarry = carry && wordCount(carry) <= 3 && !/\d/.test(carry) ? carry : '';
      proseParenActive = /[،,]\s*$/.test(line) || proseCarry !== '';
      continue;
    }
    proseCarry = '';
    proseParenActive = false;

    // "جميع أنواع السمك حسب الطلب —": kept, unpriced, flagged.
    if (/حسب الطلب/.test(line)) {
      const name = cleanName(line.replace(/حسب الطلب/g, '').replace(/[—–\-.\s]+$/, ''));
      if (name.length >= 2) {
        pushItem({
          name,
          description: 'حسب الطلب — يحتاج سعراً قبل الاستيراد',
          price: null,
          suspect: true,
        });
        continue;
      }
    }

    // Table rows: with a calories column, the trailing number (or
    // range, or dash) is calories — strip it before price finding so
    // it can never become a size price ("فافخينة 30 / 15 / 12 89",
    // "مشكل خضار ... 9 65 – 145", "بيتزا ديناميت 35 / 25 / 15 —").
    let rowLine = line;
    let rowCalories: string | null = null;
    if (table?.calories) {
      const cal = rowLine.match(/\s(\d{1,5}(?:\s*[–—-]\s*\d{1,5})?|—|–)\s*$/);
      if (cal && /\d/.test(rowLine.slice(0, cal.index))) {
        rowCalories = /^\d/.test(cal[1]) ? cal[1].replace(/\s+/g, ' ') : null;
        rowLine = rowLine.slice(0, cal.index).trim();
      }
    }

    const priceMatch = findPrice(rowLine);

    if (!priceMatch) {
      const heading = looksLikeHeading(line, fontSize, medianFont);
      if (heading) {
        // Title block before the first section: a big store name whose
        // next line is not a priced item is furniture, not a category.
        const next = lines[i + 1];
        const isTitle =
          items.length === 0 &&
          !currentCategory &&
          next !== undefined &&
          !findPrice(next.text) &&
          (!isHeadingKeyword(cleanCategoryName(line)) ||
            (!!fontSize && !!medianFont && fontSize > medianFont * 1.5));
        if (isTitle) continue;
        startCategory(cleanCategoryName(line));
        continue;
      }
      const bullet = /^[•·*\-–—]\s+/.test(line);
      if (!currentCategory) {
        // Unpriced lines before the first section are the title block
        // (store name, address, phone) — never products.
        continue;
      }
      if (!lastItem || bullet) {
        // Item without a price (start of a section, or bulleted list).
        const name = cleanName(line.replace(/\s+\d{2,5}\s*$/, ''));
        if (name.length < 2 || wordCount(name) > 10) continue;
        pushItem({
          name,
          description: '',
          price: null,
          suspect: isSuspectItem(name, null),
        });
      } else {
        // Description line belonging to the previous item.
        const desc = cleanName(line);
        const target = lastItem as ParsedMenuItem | null;
        if (desc && target) {
          target.description = target.description
            ? `${target.description} ${desc}`
            : desc;
        }
      }
      continue;
    }

    const before = rowLine.slice(0, priceMatch.start);
    const after = rowLine.slice(priceMatch.end);
    // Name is the longer side; the shorter side (if any) is description.
    let name = cleanName(before);
    let description = cleanName(after);
    if (name.length < 2 && description.length >= 2) {
      [name, description] = [description, name];
    }
    if (name.length < 2) continue;
    const notes: string[] = [];
    if (table?.kilo && priceMatch.sizePrices && priceMatch.sizePrices.length > 1) {
      const sorted = priceMatch.sizePrices;
      notes.push(`كيلو: ${sorted[sorted.length - 1]} — نصف كيلو: ${sorted[0]}`);
    } else if (priceMatch.sizePrices && priceMatch.sizePrices.length > 1) {
      notes.push(`أسعار الأحجام: ${priceMatch.sizePrices.join(' / ')}`);
    }
    const calories = rowCalories ?? (priceMatch.calories !== undefined ? String(priceMatch.calories) : null);
    if (calories !== null) notes.push(`السعرات: ${calories}`);
    pushItem({
      name: cleanName(name.replace(/\s+\d{1,3}\s*$/, (mm) => (priceMatch.sizePrices ? '' : mm))),
      description: [description, ...notes].filter(Boolean).join(' — '),
      price: Math.round(priceMatch.price * 100) / 100,
      sizePrices: priceMatch.sizePrices,
      suspect: isSuspectItem(name, priceMatch.price),
    });
  }

  const usedCategories = categoryOrder.filter((c) => items.some((it) => it.categoryName === c));
  return {
    categoryNames: usedCategories,
    items,
    categoryNotes: Object.keys(categoryNotes).length ? categoryNotes : undefined,
  };
}

/**
 * Marks which parsed items already exist (same normalized name inside the
 * same normalized category) or repeat inside the import itself. Returns a
 * set of item keys to skip by default in the preview.
 */
export function findDuplicateMenuItems(
  items: ParsedMenuItem[],
  existing: Array<{ name: string; categoryName: string }>
): Set<string> {
  const seen = new Set(
    existing.map((e) => `${menuNameKey(e.categoryName)}::${menuNameKey(e.name)}`)
  );
  const duplicates = new Set<string>();
  for (const item of items) {
    const key = `${menuNameKey(item.categoryName)}::${menuNameKey(item.name)}`;
    if (seen.has(key)) duplicates.add(item.key);
    else seen.add(key);
  }
  return duplicates;
}

// ------------------------------------------------------- PDF extraction

interface PdfTextItem {
  str: string;
  transform: number[];
  width?: number;
  height?: number;
  hasEOL?: boolean;
}

/**
 * Groups positioned text items into reading-order lines.
 *
 * Real Arabic menu PDFs (Chromium/Skia output) emit one text item per
 * letter or letter fragment, with the actual word spaces as separate
 * " " items and table columns separated by wide gaps. Joining every
 * fragment with a space therefore shatters words (ن س ك ا ف ي ه) and
 * loses word boundaries. Instead fragments are concatenated directly
 * and a space is inserted only where the PDF itself has one: an
 * explicit space item, whitespace inside a fragment, or a horizontal
 * gap clearly wider than letter spacing (word/column separation).
 * Arabic Presentation Forms (U+FB50–U+FEFF) count as Arabic when
 * deciding reading direction — most glyphs in such files use them.
 */
export function groupPdfTextItems(items: PdfTextItem[]): MenuTextLine[] {
  const rows: Array<{
    y: number;
    parts: Array<{ x: number; width: number; text: string; size: number }>;
  }> = [];
  for (const item of items) {
    const text = item.str ?? '';
    if (!text) continue;
    const x = item.transform?.[4] ?? 0;
    const y = item.transform?.[5] ?? 0;
    const size = Math.abs(item.transform?.[3] ?? item.height ?? 0);
    const row = rows.find((r) => Math.abs(r.y - y) <= Math.max(2, size * 0.4));
    const part = { x, width: Math.abs(item.width ?? 0), text, size };
    if (row) row.parts.push(part);
    else rows.push({ y, parts: [part] });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map((row) => {
    const joined = row.parts.map((p) => p.text).join('');
    const arabic = (joined.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFEFF]/g) ?? []).length;
    const latin = (joined.match(/[A-Za-z]/g) ?? []).length;
    const rtl = arabic >= latin && arabic > 0;
    // Arabic reads right-to-left: rightmost fragment first.
    const parts = [...row.parts].sort((a, b) => (rtl ? b.x - a.x : a.x - b.x));
    const sizes = parts.map((p) => p.size).filter((s) => s > 0);
    let text = '';
    let prev: (typeof parts)[number] | null = null;
    for (const part of parts) {
      if (!part.text.trim()) {
        // Explicit space item from the PDF: a real word boundary.
        if (text && !text.endsWith(' ')) text += ' ';
        prev = part;
        continue;
      }
      if (prev && text && !text.endsWith(' ') && !/^\s/.test(part.text)) {
        const gap = rtl
          ? prev.x - (part.x + part.width)
          : part.x - (prev.x + prev.width);
        const size = Math.max(prev.size, part.size, 1);
        // Letter fragments touch (gap ≈ 0); words/columns are separated.
        if (gap > Math.max(1.2, size * 0.16)) text += ' ';
      }
      text += part.text;
      prev = part;
    }
    return {
      text: text.replace(/\s+/g, ' ').trim(),
      fontSize: sizes.length ? Math.max(...sizes) : undefined,
    };
  }).filter((l) => l.text.length > 0);
}

/**
 * Extracts text lines from a menu PDF entirely in the browser. pdfjs-dist
 * is dynamically imported so it never weighs down the main bundle; its
 * worker is emitted as a separate asset and resolved relative to the app
 * base, so it works under the GitHub Pages /METJAR/ subpath.
 */
export async function extractMenuPdfLines(file: File): Promise<MenuTextLine[]> {
  if (file.size > MAX_MENU_PDF_BYTES) {
    throw new MenuPdfError(
      'too_large',
      `حجم الملف أكبر من ${Math.round(MAX_MENU_PDF_BYTES / (1024 * 1024))} ميجابايت. اختر ملف منيو أصغر.`
    );
  }
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();

  const data = new Uint8Array(await file.arrayBuffer());
  const loadingTask = pdfjs.getDocument({ data });
  let pdf;
  try {
    pdf = await loadingTask.promise;
  } catch (err) {
    const name = err instanceof Error ? err.name : '';
    if (name === 'PasswordException') {
      throw new MenuPdfError('password', 'الملف محمي بكلمة مرور. أزل الحماية ثم حاول مجدداً.');
    }
    throw new MenuPdfError('invalid', 'تعذر قراءة الملف. تأكد أنه ملف PDF سليم ثم حاول مجدداً.');
  }

  try {
    if (pdf.numPages > MAX_MENU_PDF_PAGES) {
      throw new MenuPdfError(
        'too_many_pages',
        `الملف فيه ${pdf.numPages} صفحة، والحد الأقصى ${MAX_MENU_PDF_PAGES} صفحة للاستيراد.`
      );
    }
    const lines: MenuTextLine[] = [];
    for (let pageNo = 1; pageNo <= pdf.numPages; pageNo++) {
      const page = await pdf.getPage(pageNo);
      const content = await page.getTextContent();
      lines.push(...groupPdfTextItems(content.items as PdfTextItem[]));
    }
    const totalChars = lines.reduce((sum, l) => sum + l.text.length, 0);
    if (totalChars < MIN_MENU_TEXT_CHARS) {
      throw new MenuPdfError(
        'no_text',
        'لم نجد نصاً قابلاً للقراءة في هذا الملف؛ يبدو أنه منيو مصوّر (صور). قراءة الصور OCR غير متاحة بعد، فاستخدم ملف PDF نصياً أو أضف المنتجات يدوياً.'
      );
    }
    return lines;
  } finally {
    await loadingTask.destroy().catch(() => undefined);
  }
}
