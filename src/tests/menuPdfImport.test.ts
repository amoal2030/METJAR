import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findDuplicateMenuItems,
  groupPdfTextItems,
  normalizeMenuDigits,
  normalizeMenuText,
  parseMenuLines,
} from '../services/menuPdfImport';

test('arabic menu: categories, arabic digits, riyal prices, description', () => {
  const menu = parseMenuLines([
    'قائمة الطعام',
    'المقبلات',
    'حمص بالطحينة .... ١٨ ر.س',
    'يقدم مع خبز محمص وزيت زيتون',
    'متبل باذنجان - 20 ريال',
    'المشروبات',
    'عصير برتقال طازج ١٥٫٥٠ ر.س',
    'قهوة عربية 12',
  ]);
  assert.deepEqual(menu.categoryNames, ['المقبلات', 'المشروبات']);
  assert.equal(menu.items.length, 4);
  assert.deepEqual(
    menu.items.map((i) => [i.categoryName, i.name, i.price]),
    [
      ['المقبلات', 'حمص بالطحينة', 18],
      ['المقبلات', 'متبل باذنجان', 20],
      ['المشروبات', 'عصير برتقال طازج', 15.5],
      ['المشروبات', 'قهوة عربية', 12],
    ]
  );
  assert.equal(menu.items[0].description, 'يقدم مع خبز محمص وزيت زيتون');
});

test('english menu: caps headings, dollar and SAR prices, dotted leaders', () => {
  const menu = parseMenuLines([
    'APPETIZERS',
    'Hummus ........ $8.50',
    'Served with warm pita bread',
    'MAINS',
    'Grilled Chicken - SAR 45',
    'Beef Burger 38.00',
  ]);
  assert.deepEqual(menu.categoryNames, ['APPETIZERS', 'MAINS']);
  assert.deepEqual(
    menu.items.map((i) => [i.name, i.price]),
    [
      ['Hummus', 8.5],
      ['Grilled Chicken', 45],
      ['Beef Burger', 38],
    ]
  );
  assert.equal(menu.items[0].description, 'Served with warm pita bread');
});

test('price-first lines (RTL extraction order) still parse', () => {
  const menu = parseMenuLines(['المشويات', '٦٥ ر.س كباب لحم', '55 مشكل مشويات']);
  assert.deepEqual(
    menu.items.map((i) => [i.name, i.price]),
    [
      ['كباب لحم', 65],
      ['مشكل مشويات', 55],
    ]
  );
});

test('item without price is kept with null price, never silent zero', () => {
  const menu = parseMenuLines(['الحلويات', 'كنافة نابلسية', 'بسبوسة بالقشطة 22 ر.س']);
  assert.equal(menu.items.length, 2);
  assert.equal(menu.items[0].name, 'كنافة نابلسية');
  assert.equal(menu.items[0].price, null);
  assert.equal(menu.items[1].price, 22);
});

test('noise lines are ignored: phone, page, tax note, dates, url', () => {
  const menu = parseMenuLines([
    'صفحة 2',
    'للطلب: 0501234567',
    'الأسعار تشمل الضريبة',
    'www.example.com',
    'منذ 2019',
    'السلطات',
    'سلطة سيزر 28 ر.س',
    '- 3 -',
  ]);
  assert.deepEqual(menu.categoryNames, ['السلطات']);
  assert.equal(menu.items.length, 1);
  assert.equal(menu.items[0].name, 'سلطة سيزر');
});

test('items before any heading land in a default category', () => {
  const menu = parseMenuLines(['شاورما دجاج 14 ر.س', 'شاورما لحم 17 ر.س']);
  assert.deepEqual(menu.categoryNames, ['بدون تصنيف']);
  assert.equal(menu.items.length, 2);
});

test('larger font line is a heading even without a known keyword', () => {
  const menu = parseMenuLines([
    { text: 'من تنورنا', fontSize: 22 },
    { text: 'خبز تنور بالجبن 9 ر.س', fontSize: 12 },
    { text: 'فطيرة زعتر 7 ر.س', fontSize: 12 },
    { text: 'من البحر', fontSize: 22 },
    { text: 'سمك مشوي 70 ر.س', fontSize: 12 },
    { text: 'روبيان مقلي 55 ر.س', fontSize: 12 },
  ]);
  assert.deepEqual(menu.categoryNames, ['من تنورنا', 'من البحر']);
  assert.equal(menu.items.length, 4);
});

test('duplicates: existing catalog and repeats inside the import', () => {
  const menu = parseMenuLines([
    'المقبلات',
    'حمص 18 ر.س',
    'حمص 18 ر.س',
    'متبل 20 ر.س',
    'المشروبات',
    'حمص 10 ر.س',
  ]);
  const duplicates = findDuplicateMenuItems(menu.items, [
    { name: 'متبل', categoryName: 'المقبلات' },
  ]);
  // second حمص in المقبلات repeats; متبل already exists; حمص under
  // المشروبات is a different category so it is not a duplicate.
  assert.deepEqual([...duplicates].sort(), [menu.items[1].key, menu.items[2].key].sort());
});

test('normalizeMenuDigits converts arabic-indic and eastern digits', () => {
  assert.equal(normalizeMenuDigits('١٢٣٫٤٥'), '123.45');
  assert.equal(normalizeMenuDigits('۱۲۳'), '123');
});

test('groupPdfTextItems orders rows top-down and arabic right-to-left', () => {
  const lines = groupPdfTextItems([
    { str: 'ر.س', transform: [12, 0, 0, 12, 60, 700] },
    { str: '18', transform: [12, 0, 0, 12, 90, 700] },
    { str: 'حمص', transform: [12, 0, 0, 12, 400, 700] },
    { str: 'المقبلات', transform: [20, 0, 0, 20, 380, 740] },
  ]);
  assert.equal(lines[0].text, 'المقبلات');
  assert.equal(lines[0].fontSize, 20);
  assert.equal(lines[1].text, 'حمص 18 ر.س');
});

test('real broasted menu: presentation forms, size prices, calories, page header', () => {
  const menu = parseMenuLines([
    'ﻣ ﻧ ﯾ و ﺑ رو ﺳ ﺗ د ﻣ ﺷ وار ا ﻟ ﻔ ر ﺳ ﺎ ن Page 6 of',
    'ﺑ ﺎ ﺳ ﺗ ﺎ',
    'ﺑ ﺎ ﺳ ﺗ ﺎ ﻧ ﻘ ﺎ ﻧ ق 30 / 20 / 15 256',
    'ﻣ ﺷ وي ﻣ ﺷ ﻛ ل 34 433',
    'ﺑ ﯾ ﺗ زا ﺳ ﺑ ﯾ ﺷ ل 35 / 25 / 15 664',
    'ﻣ ﺎ ء 1 0',
  ]);
  // Page header never becomes a product; باستا heading is a category.
  assert.equal(menu.items.length, 4);
  assert.deepEqual(
    menu.items.map((i) => [i.name, i.price, i.sizePrices ?? null, i.suspect]),
    [
      ['باستا نقانق', 15, [15, 20, 30], false],
      ['مشوي مشكل', 34, null, false],
      ['بيتزا سبيشل', 15, [15, 25, 35], false],
      // "ماء 1 0" is price 1 with 0 calories, not a zero-price suspect.
      ['ماء', 1, null, false],
    ]
  );
  assert.equal(menu.items[0].categoryName, 'باستا');
  assert.match(menu.items[0].description, /السعرات: 256/);
  assert.match(menu.items[1].description, /السعرات: 433/);
  // No inflated calorie price and no default offer price anywhere.
  assert.ok(menu.items.every((i) => i.price === null || i.price <= 34));
});

test('normalizeMenuText merges spaced arabic without breaking short words', () => {
  assert.equal(normalizeMenuText('ﺑ ﯾ ﺗ زا ﺳ ﺑ ﯾ ﺷ ل'), 'بيتزا سبيشل');
  assert.equal(normalizeMenuText('حمص في الفرن'), 'حمص في الفرن');
  assert.equal(normalizeMenuText('ﻣ ﺎ ء'), 'ماء');
});

test('repeated page header lines are furniture, not products', () => {
  const header = 'منيو بروستد مشوار الفرسان';
  const menu = parseMenuLines([
    header, 'المقبلات', 'حمص 18 ر.س',
    header, 'متبل 20 ر.س',
    header, 'المشروبات', 'عصير 15 ر.س',
  ]);
  assert.deepEqual(menu.categoryNames, ['المقبلات', 'المشروبات']);
  assert.equal(menu.items.length, 3);
});

test('groupPdfTextItems joins letter fragments, keeps real word spaces', () => {
  // Chromium/Skia Arabic PDFs: one item per letter fragment, explicit
  // " " items between words, wide gaps between table columns.
  const frag = (str: string, x: number, width: number) => ({
    str,
    width,
    transform: [9.5, 0, 0, 9.5, x, 700],
  });
  const lines = groupPdfTextItems([
    frag('ب', 379, 6), frag('رو', 359, 20), frag('ﺳ', 345, 13),
    frag('ﺗ', 339, 6), frag('د', 331, 8), frag(' ', 324, 9),
    frag('ﻣ', 315, 9), frag('ﺷ', 301, 13), frag('وار', 264, 37),
    frag('18', 90, 12),
  ]);
  assert.equal(lines.length, 1);
  assert.equal(normalizeMenuText(lines[0].text), 'بروستد مشوار 18');
});

test('real Meshwar menu: 11 numbered sections, tables, prose, offer, on-request', () => {
  // Lines as pdfjs extraction now yields them from the real 6-page
  // menu (presentation forms, font sizes), one or more rows per
  // section plus every critical shape.
  const h = (text: string) => ({ text, fontSize: 13 });
  const r = (text: string) => ({ text, fontSize: 9.5 });
  const menu = parseMenuLines([
    { text: 'ﺑروﺳﺗد ﻣﺷوار اﻟﻔرﺳﺎن', fontSize: 22 },
    { text: 'MESHWAR AL FORSAN BROASTED', fontSize: 11 },
    r('ﻣﺣطﺔ ﺑﺗرو ھﻼ – ﺣﻲ اﻟﻔرﺳﺎن – ﺧط اﻟدﻣﺎم اﻟرﯾﺎض اﻟﺳرﯾﻊ'),
    r('ﻟﻠطﻠب واﻟﺗواﺻل: 1352 011 053 / 1327 011 053 )اﺗﺻل ﻗﺑل أن ﺗﺻل('),
    h('1. اﻟﻣﺷروﺑﺎت اﻟﺳﺎﺧﻧﺔ )Hot Drinks('),
    r('اﻟﺻﻧف ﺻﻐﯾر وﺳط ﻛﺑﯾر'),
    r('ﻧﺳﻛﺎﻓﯾﮫ ﺣﻠﯾب 3 4 5'),
    r('ﺷﺎي ﺳﺎدة 1 2 3'),
    h('2. اﻟﻌﺻﺎﺋر )Juices('),
    r('اﻟﺻﻧف اﻟﺳﻌر )ﺣﺳب اﻟﺣﺟم( اﻟﺳﻌرات اﻟﺣرارﯾﺔ'),
    r('ﻓﺎﻓﺧﯾﻧﺔ 30 / 15 / 12 89'),
    r('ﻣﺎﻧﺟو ﺟﺎھز 30 / 15 / 8 / 6 87'),
    r('ﻣﺎء 1 0'),
    r('ﺑﯾﺑﺳﻲ 2.5 100'),
    { text: 'ﻣﻧﯾو ﺑروﺳﺗد ﻣﺷوار اﻟﻔرﺳﺎن Page 1 of 6', fontSize: 8.5 },
    h('3. اﻟﺑروﺳﺗد )Broasted('),
    r('اﻟﺻﻧف اﻟﺳﻌر اﻟﺳﻌرات اﻟﺣرارﯾﺔ'),
    r('ﺑروﺳﺗد ﻋﺎدي )4 ﻗطﻊ( 18 265'),
    r('ﺻﺣن ﺛوم 6 95'),
    h('4. اﻟﻣﺷوﯾﺎت واﻹﯾداﻣﺎت )Grilled('),
    r('اﻟﺻﻧف اﻟﺳﻌر اﻟﺳﻌرات اﻟﺣرارﯾﺔ'),
    r('ﻣﺷﻛل ﺧﺿﺎر / ﺑﺎﻣﯾﺔ / ﻣﻠوﺧﯾﺔ / ﻣﺷﻛل ﻓرن / ﻣﺳﻘﻌﺔ ﺑﺎذﻧﺟﺎن 9 65 – 145'),
    r('ﻣﺷوي ﻣﺷﻛل 34 433'),
    r('ﺟﻣﯾﻊ أﻧواع اﻟﺳﻣك ﺣﺳب اﻟطﻠب —'),
    h('5. ﻋروض اﻟﻣﺷوﯾﺎت ﺑﺎﻟﻛﯾﻠو'),
    r('ﻋرض ﻣﺟﺎﻧﻲ ﻣﻊ ﻛل طﻠب: ﺗﺣﺻل ﻣﺟﺎﻧﺎ ً ﻋﻠﻰ ﺳﯾﺦ ﻓﻠﻔل + ﺳﯾﺦ طﻣﺎطم + ﺳﯾﺦ ﺑﺻل + ﺻﺣن ﺛوم.'),
    r('اﻟﺻﻧف 1 ﻛﯾﻠو )16 ﺳﯾﺦ( 1/2 ﻛﯾﻠو )8 أﺳﯾﺎخ('),
    r('أوﺻﺎل ﻟﺣم 125 65'),
    h('6. اﻟوﺟﺑﺎت اﻟﺳرﯾﻌﺔ )Meals('),
    r('اﻟﺻﻧف اﻟﺳﻌر اﻟﺳﻌرات اﻟﺣرارﯾﺔ'),
    r('وﺟﺑﺔ زﻧﺟر دﺟﺎج ﻋﻠﻰ ﺧﺑز ﺗورﺗﯾﻼ 20 230'),
    h('7. اﻟﺷﺎورﻣﺎ )Shawarma('),
    r('اﻟﺻﻧف اﻟﺳﻌر اﻟﺳﻌرات اﻟﺣرارﯾﺔ'),
    r('ﺳﻧدوﯾش ﺷﺎورﻣﺎ ﺻﻐﯾر 7 325'),
    h('8. اﻟﺑﯾﺗزا )Pizza('),
    r('اﻟﺻﻧف اﻟﺳﻌر )ﻛﺑﯾر / وﺳط / ﺻﻐﯾر( اﻟﺳﻌرات اﻟﺣرارﯾﺔ'),
    r('ﺑﯾﺗزا ﺳﺑﯾﺷل 35 / 25 / 15 664'),
    r('ﺑﯾﺗزا دﯾﻧﺎﻣﯾت 35 / 25 / 15 —'),
    h('9. اﻟﺑﺎﺳﺗﺎ )Pasta('),
    r('اﻟﺻﻧف اﻟﺳﻌر )ﻛﺑﯾر / وﺳط / ﺻﻐﯾر( اﻟﺳﻌرات اﻟﺣرارﯾﺔ'),
    r('ﺑﺎﺳﺗﺎ ﻧﻘﺎﻧق 30 / 20 / 15 256'),
    h('10. اﻟﻔطﺎﺋر )The Pies('),
    r('ﻓطﺎﺋر ﺑﺳﻌر 8 / 5 ﷼: ﻓﺎھﯾﺗﺎ اﻟدﺟﺎج، ﻟﺣم ﻣﻔروم ﺑﺎﻟﺟﺑن، ﺟﺑن ﻧﻘﺎﻧق، ﺟﺑن ﻣﻛس، ﺟﺑن ﺑﺎﻟزﯾﺗون.'),
    r('ﻓطﺎﺋر ﺑﺳﻌر 7 / 5 ﷼: دﺟﺎج ﺳﺎدة، ﺟﺑن ﺑﯾض،'),
    r('ﺟﺑن ﺑﺎﻟﺧﺿﺎر، ﻓطﯾرة ﺟﺑن ﺣﻠوم، ﻗﺷطﺔ.'),
    r('ﻓطﺎﺋر ﻣﺷﻛل ﺻﻐﯾر: 30 ﷼ | ﻓطﺎﺋر ﻣﺷﻛل ﻛﺑﯾر: 55 ﷼.'),
    h('11. اﻟﺳﺎﻧدوﯾﺷﺎت واﻟﺑطﺎطس واﻟﻣﻘﺑﻼت'),
    r('اﻟﺳﺎﻧدوﯾﺷﺎت واﻟﺑرﺟر: زﻧﺟر دﺟﺎج ﺗورﺗﯾﻼ )12(، ﻓﯾﻠﯾﮫ ﺣراق )12(، رول'),
    r('ﺳﻣك )12(، ﺑرﺟر دﺟﺎج/ﻟﺣم ﻋﺎدي )7(، أﺻﺎﺑﻊ ﺑرﺟر )10(.'),
    r('اﻟﺑطﺎطس: ﺑطﺎطس ﻛرﺳﺑﻲ ﻛﺑﯾر )16(، ﺻﺣن ﺑطﺎطس ﺻﻐﯾر ﺟﺑن )7(،'),
    r('ﺻﺣن ﺑطﺎطس ﻛﺑﯾر ﺟﺑن )16(.'),
    r('اﻟﻣﻘﺑﻼت: ﺣﻣص )7(، ﻣﺗﺑل )7(، ﺣﺑﺗﯾن ﺛوم )1(، ﺻﺣن ﺑطﺎطس )6(.'),
  ]);

  assert.deepEqual(menu.categoryNames, [
    'المشروبات الساخنة', 'العصائر', 'البروستد', 'المشويات والإيدامات',
    'عروض المشويات بالكيلو', 'الوجبات السريعة', 'الشاورما', 'البيتزا',
    'الباستا', 'الفطائر', 'الساندويشات والبطاطس والمقبلات',
  ]);
  const byName = (name: string) => menu.items.find((i) => i.name === name);
  // Critical rows: name, base price, size prices, calories in description.
  assert.deepEqual(
    [byName('نسكافيه حليب')?.price, byName('نسكافيه حليب')?.sizePrices],
    [3, [3, 4, 5]]
  );
  assert.deepEqual(
    [byName('فافخينة')?.price, byName('فافخينة')?.sizePrices],
    [12, [12, 15, 30]]
  );
  assert.match(byName('فافخينة')?.description ?? '', /السعرات: 89/);
  assert.deepEqual(
    [byName('مانجو جاهز')?.price, byName('مانجو جاهز')?.sizePrices],
    [6, [6, 8, 15, 30]]
  );
  assert.equal(byName('ماء')?.price, 1);
  assert.match(byName('ماء')?.description ?? '', /السعرات: 0/);
  assert.equal(byName('بيبسي')?.price, 2.5);
  assert.equal(byName('بروستد عادي (4 قطع)')?.price, 18);
  assert.match(byName('بروستد عادي (4 قطع)')?.description ?? '', /السعرات: 265/);
  assert.equal(byName('صحن ثوم')?.price, 6);
  assert.equal(byName('مشوي مشكل')?.price, 34);
  const veg = menu.items.find((i) => i.name.startsWith('مشكل خضار'));
  assert.equal(veg?.price, 9);
  assert.match(veg?.description ?? '', /السعرات: 65 – 145/);
  const fish = byName('جميع أنواع السمك');
  assert.equal(fish?.price, null);
  assert.equal(fish?.suspect, true);
  assert.deepEqual(
    [byName('أوصال لحم')?.price, byName('أوصال لحم')?.sizePrices],
    [65, [65, 125]]
  );
  assert.match(byName('أوصال لحم')?.description ?? '', /كيلو: 125 — نصف كيلو: 65/);
  assert.match(menu.categoryNotes?.['عروض المشويات بالكيلو'] ?? '', /عرض مجاني/);
  assert.deepEqual(
    [byName('بيتزا سبيشل')?.price, byName('بيتزا سبيشل')?.sizePrices],
    [15, [15, 25, 35]]
  );
  assert.match(byName('بيتزا سبيشل')?.description ?? '', /السعرات: 664/);
  assert.deepEqual(byName('بيتزا ديناميت')?.sizePrices, [15, 25, 35]);
  assert.deepEqual(
    [byName('فطيرة فاهيتا الدجاج')?.price, byName('فطيرة فاهيتا الدجاج')?.sizePrices],
    [5, [5, 8]]
  );
  // Wrapped prose pies keep their group's prices.
  assert.deepEqual(byName('فطيرة قشطة')?.sizePrices, [5, 7]);
  assert.equal(byName('فطائر مشكل صغير')?.price, 30);
  assert.equal(byName('فطائر مشكل كبير')?.price, 55);
  assert.equal(byName('رول سمك')?.price, 12);
  assert.equal(byName('برجر دجاج/لحم عادي')?.price, 7);
  assert.equal(byName('صحن بطاطس كبير جبن')?.price, 16);
  assert.equal(byName('حمص')?.price, 7);
  // No furniture became a product, and no calorie became a price/size.
  assert.ok(menu.items.every((i) => !/MESHWAR|محطة|الصنف|Page|عرض مجاني/.test(i.name)));
  assert.ok(menu.items.every((i) => i.price === null || i.price <= 65));
  assert.ok(
    menu.items.every((i) => (i.sizePrices ?? []).every((p) => p <= 125))
  );
});
