import assert from 'node:assert/strict';
import test from 'node:test';
import {
  findDuplicateMenuItems,
  groupPdfTextItems,
  normalizeMenuDigits,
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
  assert.deepEqual(menu.categoryNames, ['عام']);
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
