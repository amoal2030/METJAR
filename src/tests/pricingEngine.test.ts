import test from 'node:test';
import assert from 'node:assert/strict';
import {
  addonGroupBounds,
  computeProductBranchPricing,
  optionGroupBounds,
  verifyAndBuildOrderPricing,
} from '../services/pricingEngine';
import type {
  Branch,
  BranchProductOverride,
  Offer,
  Product,
  ProductAddonGroup,
  ProductOptionGroup,
} from '../types/metjar';

const branch: Branch = {
  id: 'br_1',
  orgId: 'org_1',
  name: 'الفرع الرئيسي',
  address: 'الرياض',
  phone: '0500000000',
  workingHours: '9-23',
  status: 'open',
  supportsPickup: true,
  supportsDelivery: true,
  deliveryFee: 10,
  createdAt: '2026-12-19T10:00:00.000Z',
};

const product: Product = {
  id: 'prd_1',
  orgId: 'org_1',
  name: 'برجر',
  description: '',
  imageDataUrl: null,
  basePrice: 40,
  categoryId: 'cat_1',
  isAvailable: true,
  isVisibleInStore: true,
  optionGroupIds: ['opt_size', 'opt_sauce'],
  addonGroupIds: ['add_extras'],
  createdAt: '2026-12-19T10:00:00.000Z',
};

const sizeGroup: ProductOptionGroup = {
  id: 'opt_size',
  orgId: 'org_1',
  name: 'الحجم',
  required: true,
  minSelect: 1,
  maxSelect: 1,
  choices: [
    { id: 'small', label: 'صغير', priceDelta: -5 },
    { id: 'large', label: 'كبير', priceDelta: 10 },
  ],
};

const sauceGroup: ProductOptionGroup = {
  id: 'opt_sauce',
  orgId: 'org_1',
  name: 'الصوصات',
  required: true,
  minSelect: 1,
  maxSelect: 2,
  choices: [
    { id: 'garlic', label: 'ثوم', priceDelta: 2 },
    { id: 'spicy', label: 'حار', priceDelta: 3 },
    { id: 'cheese', label: 'جبن', priceDelta: 4 },
  ],
};

const extrasGroup: ProductAddonGroup = {
  id: 'add_extras',
  orgId: 'org_1',
  name: 'إضافات',
  minSelect: 1,
  maxSelect: 2,
  items: [
    { id: 'fries', label: 'بطاطس', price: 8 },
    { id: 'drink', label: 'مشروب', price: 6 },
    { id: 'salad', label: 'سلطة', price: 7 },
  ],
};

const plainProduct: Product = { ...product, id: 'prd_plain', optionGroupIds: [], addonGroupIds: [] };

function offer(partial: Partial<Offer>): Offer {
  return {
    id: 'ofr_1',
    orgId: 'org_1',
    title: 'عرض',
    description: '',
    discountType: 'percentage',
    discountValue: 25,
    discountScope: 'base_only',
    scopeType: 'all_products',
    productIds: [],
    branchIds: [],
    startDate: '2025-01-01',
    endDate: '2028-01-01',
    isActive: true,
    createdAt: '2026-01-01T00:00:00.000Z',
    ...partial,
  };
}

function price(cartItems: Parameters<typeof verifyAndBuildOrderPricing>[0]['cartItems'], offers: Offer[] = [], overrides: BranchProductOverride[] = []) {
  return verifyAndBuildOrderPricing({
    orgId: 'org_1',
    branch,
    fulfillmentType: 'pickup',
    cartItems,
    products: [product, plainProduct],
    optionGroups: [sizeGroup, sauceGroup],
    addonGroups: [extrasGroup],
    overrides,
    offers,
  });
}

const validSelection = {
  productId: 'prd_1',
  quantity: 2,
  selectedOptionChoices: { opt_size: 'large', opt_sauce: ['garlic', 'spicy'] },
  selectedAddonIds: { add_extras: ['fries'] },
};

test('multi-choice options sum price deltas (string and array forms)', () => {
  const result = price([validSelection]);
  // unit: 40 base + 10 large + 2 garlic + 3 spicy + 8 fries = 63; qty 2.
  assert.equal(result.items[0].optionsTotal, 15);
  assert.equal(result.items[0].addonsTotal, 8);
  assert.equal(result.items[0].lineTotal, 126);
  assert.equal(result.subtotal, 126);
  assert.equal(result.discountTotal, 0);
  assert.equal(result.grandTotal, 126);
  assert.deepEqual(
    result.items[0].selectedOptions.map((o) => o.choiceLabel),
    ['كبير', 'ثوم', 'حار']
  );
});

test('option min/max violations throw instead of being silently fixed', () => {
  // Below min (sauce min 1, none chosen).
  assert.throws(
    () =>
      price([
        {
          ...validSelection,
          selectedOptionChoices: { opt_size: 'large', opt_sauce: [] },
        },
      ]),
    /اختر 1 على الأقل من «الصوصات»/
  );
  // Above max (sauce max 2, three chosen).
  assert.throws(
    () =>
      price([
        {
          ...validSelection,
          selectedOptionChoices: { opt_size: 'large', opt_sauce: ['garlic', 'spicy', 'cheese'] },
        },
      ]),
    /يمكنك اختيار 2 كحد أقصى من «الصوصات»/
  );
  // Single-choice group given two choices.
  assert.throws(
    () =>
      price([
        {
          ...validSelection,
          selectedOptionChoices: { opt_size: ['small', 'large'], opt_sauce: ['garlic'] },
        },
      ]),
    /يمكنك اختيار 1 كحد أقصى من «الحجم»/
  );
});

test('unknown, duplicate and unlinked selections throw', () => {
  assert.throws(
    () =>
      price([
        {
          ...validSelection,
          selectedOptionChoices: { opt_size: 'huge', opt_sauce: ['garlic'] },
        },
      ]),
    /اختيار غير معروف في «الحجم»/
  );
  assert.throws(
    () =>
      price([
        {
          ...validSelection,
          selectedOptionChoices: { opt_size: 'large', opt_sauce: ['garlic', 'garlic'] },
        },
      ]),
    /اخترت العنصر نفسه أكثر من مرة في «الصوصات»/
  );
  assert.throws(
    () =>
      price([
        {
          ...validSelection,
          selectedAddonIds: { add_extras: ['fries', 'fries'] },
        },
      ]),
    /اخترت العنصر نفسه أكثر من مرة في «إضافات»/
  );
  assert.throws(
    () =>
      price([
        {
          ...validSelection,
          selectedAddonIds: { add_extras: ['mystery'] },
        },
      ]),
    /إضافة غير معروفة في «إضافات»/
  );
  assert.throws(
    () =>
      price([
        {
          productId: 'prd_plain',
          quantity: 1,
          selectedOptionChoices: { opt_size: 'large' },
          selectedAddonIds: {},
        },
      ]),
    /اختيار غير مرتبط بمنتج/
  );
});

test('missing linked group throws instead of being skipped', () => {
  assert.throws(
    () =>
      verifyAndBuildOrderPricing({
        orgId: 'org_1',
        branch,
        fulfillmentType: 'pickup',
        cartItems: [validSelection],
        products: [product],
        optionGroups: [sizeGroup], // sauce group missing
        addonGroups: [extrasGroup],
        overrides: [],
        offers: [],
      }),
    /خيارات منتج «برجر» غير مكتملة/
  );
});

test('add-on minimum is enforced and max is not silently capped', () => {
  assert.throws(
    () => price([{ ...validSelection, selectedAddonIds: { add_extras: [] } }]),
    /اختر 1 على الأقل من إضافات «إضافات»/
  );
  assert.throws(
    () =>
      price([
        { ...validSelection, selectedAddonIds: { add_extras: ['fries', 'drink', 'salad'] } },
      ]),
    /يمكنك اختيار 2 كحد أقصى من إضافات «إضافات»/
  );
  // maxSelect <= 0 means unlimited for add-ons.
  const unlimited: ProductAddonGroup = { ...extrasGroup, minSelect: 0, maxSelect: 0 };
  const result = verifyAndBuildOrderPricing({
    orgId: 'org_1',
    branch,
    fulfillmentType: 'pickup',
    cartItems: [
      { ...validSelection, selectedAddonIds: { add_extras: ['fries', 'drink', 'salad'] } },
    ],
    products: [product],
    optionGroups: [sizeGroup, sauceGroup],
    addonGroups: [unlimited],
    overrides: [],
    offers: [],
  });
  assert.equal(result.items[0].addonsTotal, 21);
});

test('legacy bounds defaults: required option 1..1, add-on min 0', () => {
  assert.deepEqual(
    optionGroupBounds({ required: true } as ProductOptionGroup),
    { minSelect: 1, maxSelect: 1 }
  );
  assert.deepEqual(
    optionGroupBounds({ required: false } as ProductOptionGroup),
    { minSelect: 0, maxSelect: 1 }
  );
  assert.deepEqual(
    addonGroupBounds({ maxSelect: 3 } as ProductAddonGroup),
    { minSelect: 0, maxSelect: 3 }
  );
});

test('base_only discount applies to base price only, extras in full', () => {
  // 25% off base 40 -> 30, plus extras 23 = 53/unit.
  const result = price([validSelection], [offer({ discountScope: 'base_only' })]);
  assert.equal(result.items[0].discountPerUnit, 10);
  assert.equal(result.items[0].lineTotal, 106);
  assert.equal(result.subtotal, 126);
  assert.equal(result.discountTotal, 20);
  assert.equal(result.grandTotal, 106);

  const priced = computeProductBranchPricing({
    product,
    branchId: branch.id,
    overrides: [],
    offers: [offer({ discountScope: 'base_only' })],
    extrasTotal: 23,
  });
  assert.equal(priced.discountedPrice, 53);
  assert.equal(priced.discountPerUnit, 10);
});

test('base_and_options discount applies to base + extras; special price caps total', () => {
  // 25% off unit total 63 -> 47.25/unit.
  const pct = price([validSelection], [offer({ discountScope: 'base_and_options' })]);
  assert.equal(pct.items[0].discountPerUnit, 15.75);
  assert.equal(pct.items[0].lineTotal, 94.5);
  assert.equal(pct.grandTotal, 94.5);

  // Fixed 10 off the whole unit total.
  const fixed = price(
    [validSelection],
    [offer({ discountType: 'fixed', discountValue: 10, discountScope: 'base_and_options' })]
  );
  assert.equal(fixed.items[0].lineTotal, 106);

  // Special price 50 caps base+extras (63) at 50...
  const specialTotal = price(
    [validSelection],
    [offer({ discountType: 'special_price', discountValue: 50, discountScope: 'base_and_options' })]
  );
  assert.equal(specialTotal.items[0].lineTotal, 100);
  assert.equal(specialTotal.items[0].discountPerUnit, 13);

  // ...while base_only special price 50 does not beat base 40, so no
  // discount at all and extras are charged in full.
  const specialBase = price(
    [validSelection],
    [offer({ discountType: 'special_price', discountValue: 50, discountScope: 'base_only' })]
  );
  assert.equal(specialBase.items[0].discountPerUnit, 0);
  assert.equal(specialBase.items[0].lineTotal, 126);
});

test('best offer is chosen on the full unit total including extras', () => {
  const baseOnlyFixed = offer({
    id: 'ofr_base',
    discountType: 'fixed',
    discountValue: 12,
    discountScope: 'base_only',
  });
  const totalPct = offer({
    id: 'ofr_total',
    discountType: 'percentage',
    discountValue: 25,
    discountScope: 'base_and_options',
  });
  // With extras 23: base_only fixed -> 51; 25% of total -> 47.25 (wins).
  const withExtras = computeProductBranchPricing({
    product,
    branchId: branch.id,
    overrides: [],
    offers: [baseOnlyFixed, totalPct],
    extrasTotal: 23,
  });
  assert.equal(withExtras.appliedOffer?.id, 'ofr_total');
  assert.equal(withExtras.discountedPrice, 47.25);
  // Listing price (no extras): fixed 12 -> 28 beats 25% -> 30.
  const listing = computeProductBranchPricing({
    product,
    branchId: branch.id,
    overrides: [],
    offers: [baseOnlyFixed, totalPct],
  });
  assert.equal(listing.appliedOffer?.id, 'ofr_base');
  assert.equal(listing.discountedPrice, 28);
  assert.equal(listing.discountPerUnit, 12);
});

test('branch override custom price and availability are honored', () => {
  const override: BranchProductOverride = {
    id: 'br_1__prd_1',
    orgId: 'org_1',
    branchId: 'br_1',
    productId: 'prd_1',
    isAvailable: true,
    customPrice: 30,
    updatedAt: '2026-12-19T10:00:00.000Z',
  };
  const priced = computeProductBranchPricing({
    product,
    branchId: 'br_1',
    overrides: [override],
    offers: [],
  });
  assert.equal(priced.effectiveBasePrice, 30);
  assert.equal(priced.discountedPrice, 30);
  assert.equal(priced.isAvailableInBranch, true);

  const result = price([validSelection], [], [override]);
  assert.equal(result.items[0].unitBasePrice, 30);
  assert.equal(result.items[0].lineTotal, 106); // (30 + 23) * 2

  const unavailable = { ...override, isAvailable: false, customPrice: null };
  const pricedUnavailable = computeProductBranchPricing({
    product,
    branchId: 'br_1',
    overrides: [unavailable],
    offers: [],
  });
  assert.equal(pricedUnavailable.isAvailableInBranch, false);
  assert.throws(() => price([validSelection], [], [unavailable]), /غير متاح حالياً في فرع/);
});

test('missing required size errors in Arabic, never raw English (POS 2026-12-29)', async () => {
  assert.throws(
    () => price([{ productId: 'prd_1', quantity: 1, selectedOptionChoices: {}, selectedAddonIds: {} }]),
    (err: unknown) => {
      const message = err instanceof Error ? err.message : '';
      assert.match(message, /اختر 1 على الأقل من «الحجم» لمنتج «برجر» قبل الإضافة/);
      assert.doesNotMatch(message, /Select at least|option\(s\)|got/);
      return true;
    }
  );
  const { sanitizeUserMessage } = await import('../services/firebaseErrors');
  assert.equal(
    sanitizeUserMessage('for "الحجم" Select at least 1 option(s) from "بيتزا تونا" (got 0).'),
    'اختر 1 على الأقل من «الحجم» لمنتج «بيتزا تونا» قبل الإضافة.'
  );
});

test('POS asks for size/options in Arabic and sends selections to pricing', async () => {
  const { readFileSync } = await import('node:fs');
  const pos = readFileSync(new URL('../pages/org/sections/PosSection.tsx', import.meta.url), 'utf8');
  assert.match(pos, /اختر الحجم والخيارات ثم أضف إلى سلة البيع/);
  assert.match(pos, /pendingMissing/);
  assert.match(pos, /selectedOptionChoices: x\.line\.selectedOptionChoices/);
  assert.match(pos, /selectedAddonIds: x\.line\.selectedAddonIds/);
  assert.doesNotMatch(pos, /selectedOptionChoices: \{\}, selectedAddonIds: \{\}/);
  assert.doesNotMatch(pos, /err instanceof Error \? err\.message/);
});

test('POS manual discount is folded into lines so the order shape satisfies firestore.rules', () => {
  const plain: Product = { ...product, id: 'prd_plain', basePrice: 31, optionGroupIds: [], addonGroupIds: [] };
  const second: Product = { ...product, id: 'prd_second', basePrice: 20, optionGroupIds: [], addonGroupIds: [] };
  for (const cartItems of [
    [{ productId: 'prd_plain', quantity: 1, selectedOptionChoices: {}, selectedAddonIds: {} }],
    [
      { productId: 'prd_plain', quantity: 1, selectedOptionChoices: {}, selectedAddonIds: {} },
      { productId: 'prd_second', quantity: 3, selectedOptionChoices: {}, selectedAddonIds: {} },
    ],
  ]) {
    const priced = verifyAndBuildOrderPricing({
      orgId: 'org_1', branch, fulfillmentType: 'pickup',
      cartItems, products: [plain, second],
      optionGroups: [], addonGroups: [], overrides: [], offers: [],
      extraDiscount: 10,
    });
    // Rules equations, بنداً بنداً:
    // items[0].lineTotal == qty*(base+options+addons-discountPerUnit)
    const first = priced.items[0];
    assert.ok(Math.abs(first.lineTotal - first.quantity *
      (first.unitBasePrice + first.optionsTotal + first.addonsTotal - first.discountPerUnit)) <= 0.01);
    // subtotal - discountTotal >= items[0].lineTotal - 0.01
    assert.ok(priced.subtotal - priced.discountTotal >= first.lineTotal - 0.01);
    // grandTotal == subtotal - discountTotal + deliveryFee (pickup: 0)
    assert.equal(priced.deliveryFee, 0);
    assert.ok(Math.abs(priced.grandTotal - (priced.subtotal - priced.discountTotal)) <= 0.01);
    assert.ok(priced.items.every((i) => i.lineTotal >= 0));
    assert.ok(Math.abs(priced.discountTotal - 10) <= 0.05, `discount ${priced.discountTotal}`);
  }
});

test('POS sale of two sized products (cheaper size) satisfies firestore.rules order shape', () => {
  // محمد 2026-12-29 17:44: cart 15 SAR (عش البلبل 10 + فطيرة لبنة
  // بالخضار 5, both with «الحجم») denied at «إنشاء الطلب»
  // permission-denied, while a no-options sale succeeded. A cheaper
  // size carries a negative priceDelta, so optionsTotal was
  // negative — and isValidOrderCreate requires
  // items[0].optionsTotal >= 0 (likewise unitBasePrice/addonsTotal).
  const sizeOf = (id: string): ProductOptionGroup => ({
    id, orgId: 'org_1', name: 'الحجم', required: true, minSelect: 1, maxSelect: 1,
    choices: [
      { id: `${id}_small`, label: 'صغير', priceDelta: -5 },
      { id: `${id}_large`, label: 'كبير', priceDelta: 5 },
    ],
  });
  const nest: Product = {
    ...product, id: 'prd_nest', name: 'عش البلبل', basePrice: 15,
    optionGroupIds: ['opt_nest'], addonGroupIds: [],
  };
  const pie: Product = {
    ...product, id: 'prd_pie', name: 'فطيرة لبنة بالخضار', basePrice: 10,
    optionGroupIds: ['opt_pie'], addonGroupIds: [],
  };
  const priced = verifyAndBuildOrderPricing({
    orgId: 'org_1', branch, fulfillmentType: 'pickup',
    cartItems: [
      { productId: 'prd_nest', quantity: 1, selectedOptionChoices: { opt_nest: 'opt_nest_small' }, selectedAddonIds: {} },
      { productId: 'prd_pie', quantity: 1, selectedOptionChoices: { opt_pie: 'opt_pie_small' }, selectedAddonIds: {} },
    ],
    products: [nest, pie],
    optionGroups: [sizeOf('opt_nest'), sizeOf('opt_pie')],
    addonGroups: [], overrides: [], offers: [],
  });
  // Size prices stay exact: 10 + 5 = 15, chosen size kept on the line.
  assert.equal(priced.subtotal, 15);
  assert.equal(priced.discountTotal, 0);
  assert.equal(priced.grandTotal, 15);
  assert.deepEqual(priced.items.map((i) => i.lineTotal), [10, 5]);
  assert.deepEqual(
    priced.items.map((i) => i.selectedOptions[0]?.priceDelta), [-5, -5]);
  // Rules conditions, بنداً بنداً (isValidOrderCreate):
  for (const item of priced.items) {
    assert.ok(item.unitBasePrice >= 0, `unitBasePrice ${item.unitBasePrice}`);
    assert.ok(item.optionsTotal >= 0, `optionsTotal ${item.optionsTotal}`);
    assert.ok(item.addonsTotal >= 0, `addonsTotal ${item.addonsTotal}`);
    assert.ok(item.discountPerUnit >= 0, `discountPerUnit ${item.discountPerUnit}`);
    assert.ok(item.lineTotal >= 0);
    assert.ok(Number.isInteger(item.quantity) && item.quantity >= 1);
    assert.ok(Math.abs(item.lineTotal - item.quantity *
      (item.unitBasePrice + item.optionsTotal + item.addonsTotal - item.discountPerUnit)) <= 0.01);
  }
  assert.ok(priced.subtotal - priced.discountTotal >= priced.items[0].lineTotal - 0.01);
  assert.ok(Math.abs(priced.grandTotal -
    (priced.subtotal - priced.discountTotal + priced.deliveryFee)) <= 0.01);
});

test('POS multi-line 41 SAR cart satisfies every client-checkable isValidOrderCreate condition', () => {
  // محمد 2026-12-29 18:04: cart total 41, first line
  // «شاورما تست مع الجبن» 11 (base 11 + 0 + 0 - 0 = 11), denied at
  // «إنشاء الطلب» permission-denied, while that line alone
  // (MJ-OA3IO8UW) and a two-line sized 15 cart (MJ-1WO3MQM1)
  // succeeded. Rules check items[0] only plus totals, so a
  // multi-line cart's shape must be proven بنداً بنداً: 11+20+10.
  const cheese: Product = {
    ...product, id: 'prd_0dac55c8-ce4', name: 'شاورما تست مع الجبن',
    basePrice: 11, optionGroupIds: [], addonGroupIds: [],
  };
  const roll: Product = {
    ...product, id: 'prd_roll', name: 'وجبة رول روبيان',
    basePrice: 20, optionGroupIds: [], addonGroupIds: [],
  };
  const shawarma: Product = {
    ...product, id: 'prd_shawarma', name: 'شاورما تست',
    basePrice: 10, optionGroupIds: [], addonGroupIds: [],
  };
  const priced = verifyAndBuildOrderPricing({
    orgId: 'org_1', branch, fulfillmentType: 'pickup',
    cartItems: [
      { productId: cheese.id, quantity: 1, selectedOptionChoices: {}, selectedAddonIds: {} },
      { productId: roll.id, quantity: 1, selectedOptionChoices: {}, selectedAddonIds: {} },
      { productId: shawarma.id, quantity: 1, selectedOptionChoices: {}, selectedAddonIds: {} },
    ],
    products: [cheese, roll, shawarma],
    optionGroups: [], addonGroups: [], overrides: [], offers: [],
  });
  assert.equal(priced.items.length, 3);
  assert.ok(priced.items.length >= 1 && priced.items.length <= 100);
  assert.deepEqual(priced.items.map((i) => i.lineTotal), [11, 20, 10]);
  assert.equal(priced.subtotal, 41);
  assert.equal(priced.discountTotal, 0);
  assert.equal(priced.deliveryFee, 0);
  assert.equal(priced.grandTotal, 41);
  const first = priced.items[0];
  assert.ok(first.productId.length >= 1 && first.productId.length <= 128);
  assert.ok(!first.productId.includes('/'));
  assert.ok(first.productName.length >= 1 && first.productName.length <= 200);
  assert.ok(Number.isInteger(first.quantity) && first.quantity >= 1 && first.quantity <= 999);
  for (const item of priced.items) {
    assert.ok(item.unitBasePrice >= 0 && item.optionsTotal >= 0 &&
      item.addonsTotal >= 0 && item.discountPerUnit >= 0 && item.lineTotal >= 0);
    assert.ok(Math.abs(item.lineTotal - item.quantity *
      (item.unitBasePrice + item.optionsTotal + item.addonsTotal - item.discountPerUnit)) <= 0.01);
  }
  assert.ok(priced.subtotal - priced.discountTotal >= first.lineTotal - 0.01);
  assert.ok(priced.discountTotal >= 0 && priced.discountTotal <= priced.subtotal);
  assert.ok(Math.abs(priced.grandTotal -
    (priced.subtotal - priced.discountTotal + priced.deliveryFee)) <= 0.01);
});
