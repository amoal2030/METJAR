import {
  Branch,
  BranchProductOverride,
  Offer,
  OrderItem,
  OrderSelectedAddon,
  OrderSelectedOption,
  Product,
  ProductAddonGroup,
  ProductOptionGroup,
} from '../types/metjar';
import { primaryBranchId } from './branchAvailability';
import { productStock, productTaxPercent } from './groceryPos';

export interface PricedProductResult {
  effectiveBasePrice: number;
  /**
   * Final unit price. When extrasTotal is passed to
   * computeProductBranchPricing this INCLUDES the extras after applying
   * the winning offer according to its discountScope; without extras it
   * is the discounted base price (the listing price).
   */
  discountedPrice: number;
  /** Discount taken off one unit, consistent with discountedPrice. */
  discountPerUnit: number;
  appliedOffer: Offer | null;
  isAvailableInBranch: boolean;
}

const round2 = (n: number): number => Number(n.toFixed(2));

export interface SelectionBounds {
  minSelect: number;
  /** 0 means no upper limit. */
  maxSelect: number;
}

/**
 * Effective selection bounds for an option group, tolerant of legacy
 * documents/caches that predate minSelect/maxSelect: min defaults to
 * required ? 1 : 0 and max defaults to 1 (single choice). A required
 * group always has an effective minimum of at least 1.
 */
export function optionGroupBounds(
  group: Pick<ProductOptionGroup, 'required' | 'minSelect' | 'maxSelect'>
): SelectionBounds {
  const rawMin =
    typeof group.minSelect === 'number' && Number.isFinite(group.minSelect)
      ? Math.floor(group.minSelect)
      : group.required
        ? 1
        : 0;
  const minSelect = Math.max(0, rawMin, group.required ? 1 : 0);
  const rawMax =
    typeof group.maxSelect === 'number' && Number.isFinite(group.maxSelect)
      ? Math.floor(group.maxSelect)
      : 1;
  return { minSelect, maxSelect: rawMax > 0 ? rawMax : 0 };
}

/**
 * Effective selection bounds for an add-on group. Legacy documents
 * without minSelect default to 0; maxSelect <= 0 means no upper limit
 * (the long-standing add-on convention).
 */
export function addonGroupBounds(
  group: Pick<ProductAddonGroup, 'minSelect' | 'maxSelect'>
): SelectionBounds {
  const rawMin =
    typeof group.minSelect === 'number' && Number.isFinite(group.minSelect)
      ? Math.floor(group.minSelect)
      : 0;
  const rawMax =
    typeof group.maxSelect === 'number' && Number.isFinite(group.maxSelect)
      ? Math.floor(group.maxSelect)
      : 0;
  return { minSelect: Math.max(0, rawMin), maxSelect: rawMax > 0 ? rawMax : 0 };
}

export function isOfferCurrentlyValid(offer: Offer, branchId?: string, now = new Date()): boolean {
  if (!offer.isActive) return false;
  const parseDay = (value: string, endOfDay: boolean): Date | null => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
      const [y, m, d] = value.split('-').map(Number);
      const date = new Date(y, m - 1, d, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0);
      return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d ? date : null;
    }
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
  };
  if (offer.startDate) {
    const start = parseDay(offer.startDate, false);
    if (!start || now < start) return false;
  }
  if (offer.endDate) {
    const end = parseDay(offer.endDate, true);
    if (!end || now > end) return false;
  }
  if (branchId && offer.branchIds.length > 0 && !offer.branchIds.includes(branchId)) {
    return false;
  }
  return true;
}

/**
 * Unit price after applying one offer, honoring its explicit
 * discountScope (legacy offers without the field are 'base_only'):
 * - base_only: percentage/fixed/special price act on the base price
 *   only; extras are then added in full.
 * - base_and_options: percentage/fixed act on base + extras; a special
 *   price caps the unit total including extras.
 */
function applyOffer(offer: Offer, effectiveBasePrice: number, extrasTotal: number): number {
  const scope = offer.discountScope === 'base_and_options' ? 'base_and_options' : 'base_only';
  const value = Math.max(0, offer.discountValue);
  if (scope === 'base_only') {
    let discountedBase = effectiveBasePrice;
    if (offer.discountType === 'percentage') {
      const pct = Math.max(0, Math.min(100, value));
      discountedBase = effectiveBasePrice * (1 - pct / 100);
    } else if (offer.discountType === 'fixed') {
      discountedBase = Math.max(0, effectiveBasePrice - value);
    } else if (offer.discountType === 'special_price') {
      discountedBase = Math.min(effectiveBasePrice, value);
    }
    return Math.max(0, discountedBase + extrasTotal);
  }
  const unitTotal = effectiveBasePrice + extrasTotal;
  if (offer.discountType === 'percentage') {
    const pct = Math.max(0, Math.min(100, value));
    return Math.max(0, unitTotal * (1 - pct / 100));
  }
  if (offer.discountType === 'fixed') {
    return Math.max(0, unitTotal - value);
  }
  // special_price caps the whole unit total including extras.
  return Math.max(0, Math.min(unitTotal, value));
}

export function computeProductBranchPricing(params: {
  product: Product;
  branchId: string;
  overrides: BranchProductOverride[];
  offers: Offer[];
  /**
   * Total of the selected option price deltas + add-on prices for one
   * unit. Defaults to 0 (listing price). When provided, the best offer
   * is chosen on the full unit total and discountedPrice /
   * discountPerUnit include the extras, so cart and order agree.
   */
  extrasTotal?: number;
  now?: Date;
  /** False for an extra branch: no override means unavailable (empty
   * by default). Defaults true for legacy single-branch callers. */
  branchIsPrimary?: boolean;
}): PricedProductResult {
  const { product, branchId, overrides, offers, now = new Date() } = params;
  const extrasTotal =
    typeof params.extrasTotal === 'number' && Number.isFinite(params.extrasTotal)
      ? round2(params.extrasTotal)
      : 0;
  const override = overrides.find(
    (o) => o.orgId === product.orgId && o.branchId === branchId && o.productId === product.id
  );

  const isAvailableInBranch =
    product.isVisibleInStore &&
    product.isAvailable &&
    (override ? override.isAvailable : params.branchIsPrimary !== false);

  const effectiveBasePrice =
    override && override.customPrice !== null && override.customPrice >= 0
      ? override.customPrice
      : product.basePrice;

  const unitPreDiscount = Math.max(0, effectiveBasePrice + extrasTotal);
  let bestDiscountedPrice = unitPreDiscount;
  let bestOffer: Offer | null = null;

  for (const offer of offers) {
    if (offer.orgId !== product.orgId) continue;
    if (!isOfferCurrentlyValid(offer, branchId, now)) continue;
    const appliesToProduct =
      offer.scopeType === 'all_products' ||
      ((offer.scopeType === 'product' || offer.scopeType === 'products_group') &&
        offer.productIds.includes(product.id));

    if (!appliesToProduct) continue;

    const candidatePrice = applyOffer(offer, effectiveBasePrice, extrasTotal);
    if (candidatePrice < bestDiscountedPrice) {
      bestDiscountedPrice = candidatePrice;
      bestOffer = offer;
    }
  }

  const roundedBase = round2(effectiveBasePrice);
  const roundedDiscounted = round2(bestDiscountedPrice);
  const discountPerUnit = round2(Math.max(0, round2(unitPreDiscount) - roundedDiscounted));

  return {
    effectiveBasePrice: roundedBase,
    discountedPrice: roundedDiscounted,
    discountPerUnit,
    appliedOffer: bestOffer,
    isAvailableInBranch,
  };
}

export interface CartSelectionInput {
  productId: string;
  quantity: number;
  /** optionGroupId -> choiceId (single) or choiceIds (multi-choice). */
  selectedOptionChoices: Record<string, string | string[]>;
  selectedAddonIds: Record<string, string[]>; // addonGroupId -> itemIds
  /** POS only (محمد 2026-12-29): discount on THIS line alone, in SAR
   * for the whole line quantity. Folded into the line's
   * discountPerUnit so the rules line equation stays exact. */
  itemDiscount?: number;
  /** POS only (phase 3, PIN-gated in the UI): manual unit price for
   * this line, replacing the catalog/offer unit price. Folded into
   * base/discountPerUnit so the rules line equation stays exact. */
  unitPriceOverride?: number;
}

function assertSelectionCount(params: {
  kind: 'option' | 'add-on';
  groupName: string;
  productName: string;
  count: number;
  bounds: SelectionBounds;
}): void {
  const { kind, groupName, productName, count, bounds } = params;
  if (count < bounds.minSelect) {
    throw new Error(
      kind === 'option'
        ? `اختر ${bounds.minSelect} على الأقل من «${groupName}» لمنتج «${productName}» قبل الإضافة.`
        : `اختر ${bounds.minSelect} على الأقل من إضافات «${groupName}» لمنتج «${productName}» قبل الإضافة.`
    );
  }
  if (bounds.maxSelect > 0 && count > bounds.maxSelect) {
    throw new Error(
      kind === 'option'
        ? `يمكنك اختيار ${bounds.maxSelect} كحد أقصى من «${groupName}» لمنتج «${productName}».`
        : `يمكنك اختيار ${bounds.maxSelect} كحد أقصى من إضافات «${groupName}» لمنتج «${productName}».`
    );
  }
}

function assertNoDuplicates(ids: string[], kind: string, groupName: string, productName: string): void {
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) {
      throw new Error(`اخترت العنصر نفسه أكثر من مرة في «${groupName}» لمنتج «${productName}»؛ أعد الاختيار.`);
    }
    seen.add(id);
  }
}

export function verifyAndBuildOrderPricing(params: {
  orgId: string;
  branch: Branch;
  fulfillmentType: 'pickup' | 'delivery';
  cartItems: CartSelectionInput[];
  products: Product[];
  optionGroups: ProductOptionGroup[];
  addonGroups: ProductAddonGroup[];
  overrides: BranchProductOverride[];
  offers: Offer[];
  /** All org branches: extra branches are empty unless explicitly
   * synced, so order verification matches the storefront. */
  branches?: Branch[];
  /** Delivery-area fee chosen by the customer (محمد 2026-12-27);
   * absent = the branch fee. Prepared rules allow an area fee. */
  deliveryFeeOverride?: number;
  /** Extra manual discount (POS cashier), capped at the subtotal. */
  extraDiscount?: number;
  /** POS only: org taxPercent. Tax is computed on the discounted net
   * and FOLDED into each line's unitBasePrice, so the published
   * rules equations (line total, subtotal-discount >= first line,
   * grandTotal = subtotal - discountTotal + deliveryFee) hold
   * exactly with no rules change; subtotal is then tax-inclusive
   * gross and taxTotal is the tax inside grandTotal. */
  taxPercent?: number;
}): {
  items: OrderItem[];
  subtotal: number;
  discountTotal: number;
  deliveryFee: number;
  grandTotal: number;
  taxTotal: number;
  itemDiscountTotal: number;
} {
  const {
    orgId,
    branch,
    fulfillmentType,
    cartItems,
    products,
    optionGroups,
    addonGroups,
    overrides,
    offers,
  } = params;

  const orderItems: OrderItem[] = [];
  /** Per-line share of the POS item discount, aligned with orderItems. */
  const itemDiscountShares: number[] = [];
  /** Per-line tax percent (product marker overrides org), aligned. */
  const lineTaxPercents: number[] = [];

  for (const input of cartItems) {
    if (!Number.isFinite(input.quantity) || Math.floor(input.quantity) < 1) {
      throw new Error('الكمية غير صحيحة؛ اختر كمية واحدة على الأقل.');
    }
    const qty = Math.floor(input.quantity);
    const product = products.find((p) => p.id === input.productId && p.orgId === orgId);
    if (!product) {
      throw new Error('أحد المنتجات لم يعد موجوداً في كتالوج المؤسسة؛ حدّث الصفحة وأعد المحاولة.');
    }

    // Strict validation: a selection pointing at a group that is not
    // linked to this product is an error, never silently ignored.
    for (const groupId of Object.keys(input.selectedOptionChoices ?? {})) {
      if (!product.optionGroupIds.includes(groupId)) {
        throw new Error(`اختيار غير مرتبط بمنتج «${product.name}»؛ أعد اختيار المنتج وخياراته.`);
      }
    }
    for (const groupId of Object.keys(input.selectedAddonIds ?? {})) {
      if (!product.addonGroupIds.includes(groupId)) {
        throw new Error(`إضافة غير مرتبطة بمنتج «${product.name}»؛ أعد اختيار المنتج وإضافاته.`);
      }
    }

    const selectedOptions: OrderSelectedOption[] = [];
    let optionsTotal = 0;
    for (const groupId of [...new Set(product.optionGroupIds)]) {
      const group = optionGroups.find((g) => g.id === groupId && g.orgId === orgId);
      if (!group) {
        throw new Error(`خيارات منتج «${product.name}» غير مكتملة في الكتالوج؛ راجع إعداد المنتج ثم حاول مجدداً.`);
      }
      const raw = input.selectedOptionChoices?.[groupId];
      const choiceIds = raw === undefined ? [] : Array.isArray(raw) ? raw : [raw];
      assertNoDuplicates(choiceIds, 'option', group.name, product.name);
      assertSelectionCount({
        kind: 'option',
        groupName: group.name,
        productName: product.name,
        count: choiceIds.length,
        bounds: optionGroupBounds(group),
      });
      for (const choiceId of choiceIds) {
        const choice = group.choices.find((c) => c.id === choiceId);
        if (!choice) {
          throw new Error(`اختيار غير معروف في «${group.name}» لمنتج «${product.name}»؛ أعد الاختيار.`);
        }
        if (!Number.isFinite(choice.priceDelta)) {
          throw new Error(`سعر اختيار «${choice.label}» في «${group.name}» غير صحيح؛ راجع إعداد المنتج.`);
        }
        selectedOptions.push({
          groupName: group.name,
          choiceLabel: choice.label,
          priceDelta: round2(choice.priceDelta),
        });
        optionsTotal += choice.priceDelta;
      }
    }

    const selectedAddons: OrderSelectedAddon[] = [];
    let addonsTotal = 0;
    for (const groupId of [...new Set(product.addonGroupIds)]) {
      const group = addonGroups.find((g) => g.id === groupId && g.orgId === orgId);
      if (!group) {
        throw new Error(`إضافات منتج «${product.name}» غير مكتملة في الكتالوج؛ راجع إعداد المنتج ثم حاول مجدداً.`);
      }
      const chosenIds = input.selectedAddonIds?.[groupId] ?? [];
      assertNoDuplicates(chosenIds, 'add-on', group.name, product.name);
      // No silent capping at maxSelect: out-of-bounds is an error.
      assertSelectionCount({
        kind: 'add-on',
        groupName: group.name,
        productName: product.name,
        count: chosenIds.length,
        bounds: addonGroupBounds(group),
      });
      for (const itemId of chosenIds) {
        const addonItem = group.items.find((i) => i.id === itemId);
        if (!addonItem) {
          throw new Error(`إضافة غير معروفة في «${group.name}» لمنتج «${product.name}»؛ أعد الاختيار.`);
        }
        if (!Number.isFinite(addonItem.price) || addonItem.price < 0) {
          throw new Error(`سعر إضافة «${addonItem.label}» في «${group.name}» غير صحيح؛ راجع إعداد المنتج.`);
        }
        selectedAddons.push({
          groupName: group.name,
          itemLabel: addonItem.label,
          price: round2(addonItem.price),
        });
        addonsTotal += addonItem.price;
      }
    }

    optionsTotal = round2(optionsTotal);
    addonsTotal = round2(addonsTotal);
    const extrasTotal = round2(optionsTotal + addonsTotal);

    // Price with the extras included so the winning offer and the
    // discount scope are evaluated on the real unit total — exactly
    // what the storefront cart shows for the same selection.
    const priced = computeProductBranchPricing({
      product,
      branchId: branch.id,
      branchIsPrimary: !params.branches ||
        primaryBranchId(params.branches.filter((b) => b.orgId === orgId)) === branch.id,
      overrides,
      offers,
      extrasTotal,
    });

    if (!priced.isAvailableInBranch) {
      throw new Error(`منتج «${product.name}» غير متاح حالياً في فرع «${branch.name}».`);
    }
    // Tracked stock (grocery/POS sync): never sell more than remains.
    const stock = productStock(product.description);
    if (stock !== null && qty > stock) {
      throw new Error(
        stock <= 0
          ? `نفد «${product.name}» من المخزون.`
          : `المتبقي من «${product.name}» في المخزون ${stock} فقط.`
      );
    }

    // A smaller size legitimately carries a NEGATIVE priceDelta
    // (catalog validation and the POS choice sheet both support
    // it), so optionsTotal can be negative — but firestore.rules
    // isValidOrderCreate requires items[0].optionsTotal >= 0 (and
    // unitBasePrice/addonsTotal >= 0), so every sale whose first
    // line chose a cheaper size was denied at order creation
    // (محمد 2026-12-29, POS cart 15 SAR, permission-denied at
    // «إنشاء الطلب», while a no-options sale succeeded). Fold a
    // negative optionsTotal into the base price (then add-ons) so
    // every sent component is >= 0 while the unit total, the size
    // price shown, and the line equation
    // qty*(base+options+addons-discountPerUnit) stay exact. The
    // chosen size and its signed delta remain in selectedOptions.
    let unitBasePrice = priced.effectiveBasePrice;
    if (optionsTotal < 0) {
      const fromBase = Math.min(unitBasePrice, -optionsTotal);
      unitBasePrice = round2(unitBasePrice - fromBase);
      optionsTotal = round2(optionsTotal + fromBase);
    }
    if (optionsTotal < 0) {
      const fromAddons = Math.min(addonsTotal, -optionsTotal);
      addonsTotal = round2(addonsTotal - fromAddons);
      optionsTotal = round2(optionsTotal + fromAddons);
    }
    if (optionsTotal < 0) {
      // Base + options + add-ons below zero: the unit price is
      // already clamped to 0, so send zeroed components.
      optionsTotal = 0;
    }
    if (unitBasePrice < 0) {
      // Legacy negative base price: fold it into options/add-ons
      // the same way so no sent component is negative.
      const fromOptions = Math.min(optionsTotal, -unitBasePrice);
      optionsTotal = round2(optionsTotal - fromOptions);
      unitBasePrice = round2(unitBasePrice + fromOptions);
      const fromAddons = Math.min(addonsTotal, -unitBasePrice);
      addonsTotal = round2(addonsTotal - fromAddons);
      unitBasePrice = round2(unitBasePrice + fromAddons);
      if (unitBasePrice < 0) unitBasePrice = 0;
    }

    let unitFinal = priced.discountedPrice;
    // Manual price edit (POS phase 3): the cashier's unit price wins
    // over catalog + offer. Above the priced unit, the difference
    // folds into the base price; below it, into discountPerUnit —
    // either way qty*(base+options+addons-discountPerUnit) stays
    // exactly the edited line total the rules check.
    if (typeof input.unitPriceOverride === 'number' &&
        Number.isFinite(input.unitPriceOverride) && input.unitPriceOverride >= 0) {
      const override = round2(input.unitPriceOverride);
      if (override > unitFinal) {
        unitBasePrice = round2(unitBasePrice + (override - unitFinal));
      }
      unitFinal = override;
    }

    // Rules cap items[0].quantity at 999 (isValidOrderCreate); a
    // larger cashier quantity is split into <=999 lines so the
    // sale is never rules-invalid for quantity alone.
    const lineItemDiscount = Math.max(
      0,
      typeof input.itemDiscount === 'number' && Number.isFinite(input.itemDiscount)
        ? round2(input.itemDiscount)
        : 0
    );
    for (let remainingQty = qty; remainingQty > 0; remainingQty -= 999) {
      const chunkQty = Math.min(999, remainingQty);
      orderItems.push({
        productId: product.id,
        productName: product.name.slice(0, 200),
        quantity: chunkQty,
        unitBasePrice,
        optionsTotal,
        addonsTotal,
        discountPerUnit: Math.max(0, round2(
          unitBasePrice + optionsTotal + addonsTotal - unitFinal
        )),
        lineTotal: round2(unitFinal * chunkQty),
        selectedOptions,
        selectedAddons,
      });
      itemDiscountShares.push(round2((lineItemDiscount * chunkQty) / qty));
      // POS phase 2: a per-product tax percent (product form) wins
      // over the org taxPercent; absent marker = org rate. Website
      // orders pass no taxPercent, so they stay untaxed as before.
      // taxPercent undefined = website order (untaxed, as before);
      // a number (even 0) = POS sale, where a product percent applies.
      lineTaxPercents.push(
        typeof params.taxPercent === 'number'
          ? (productTaxPercent(product.description) ?? params.taxPercent)
          : 0
      );
    }
  }

  if (orderItems.length === 0) {
    throw new Error('السلة فارغة؛ أضف منتجاً أولاً.');
  }

  if (fulfillmentType === 'delivery' && !branch.supportsDelivery) {
    throw new Error(`فرع «${branch.name}» لا يوفر التوصيل. اختر فرعاً آخر أو الاستلام.`);
  }
  if (fulfillmentType === 'pickup' && !branch.supportsPickup) {
    throw new Error(`فرع «${branch.name}» لا يوفر الاستلام. فعّل الاستلام لهذا الفرع من قسم الفروع.`);
  }

  const deliveryFee = fulfillmentType === 'delivery'
    ? round2(Math.max(0, params.deliveryFeeOverride ?? branch.deliveryFee))
    : 0;
  const round6 = (n: number): number => Number(n.toFixed(6));
  const refoldLine = (item: OrderItem) => {
    item.lineTotal = round2(
      item.quantity * (item.unitBasePrice + item.optionsTotal + item.addonsTotal - item.discountPerUnit)
    );
  };
  // Manual POS discounts must be folded INTO the lines, not only into
  // discountTotal: firestore.rules requires
  // subtotal - discountTotal >= items[0].lineTotal and each line to
  // equal qty*(base+options+addons-discountPerUnit), so a discount
  // that lives only in the totals makes every discounted cashier
  // sale rules-invalid (محمد 2026-12-29). Item discounts land on
  // their own line first; the whole-invoice discount is then
  // distributed proportionally, remainder on the last line.
  let itemDiscountTotal = 0;
  orderItems.forEach((item, index) => {
    const share = Math.min(item.lineTotal, Math.max(0, itemDiscountShares[index] ?? 0));
    if (share <= 0) return;
    itemDiscountTotal = round2(itemDiscountTotal + share);
    item.discountPerUnit = round6(item.discountPerUnit + share / item.quantity);
    refoldLine(item);
  });
  const netBeforeExtra = round2(orderItems.reduce((sum, i) => sum + i.lineTotal, 0));
  const extra = round2(Math.min(
    Math.max(0, netBeforeExtra),
    Math.max(0, params.extraDiscount ?? 0)
  ));
  if (extra > 0) {
    let remaining = extra;
    orderItems.forEach((item, index) => {
      const share = Math.min(item.lineTotal, index === orderItems.length - 1
        ? remaining
        : round2(Math.min(remaining, netBeforeExtra > 0 ? (extra * item.lineTotal) / netBeforeExtra : 0)));
      remaining = round2(remaining - share);
      if (share <= 0) return;
      item.discountPerUnit = round6(item.discountPerUnit + share / item.quantity);
      refoldLine(item);
    });
  }
  // Tax (POS phase 1): on the discounted net, folded into each
  // line's unitBasePrice — pickup orders must keep deliveryFee == 0
  // in the rules, so tax can never ride there. Subtotal below is
  // re-derived from the folded lines (tax-inclusive gross), keeping
  // grandTotal = subtotal - discountTotal + deliveryFee exact.
  // Tax per line at that line's rate (org taxPercent, or the
  // product's own percent when set), folded into the line itself.
  let taxTotal = 0;
  orderItems.forEach((item, index) => {
    const rate = Math.min(100, Math.max(0, lineTaxPercents[index] ?? 0));
    if (rate <= 0 || item.lineTotal <= 0) return;
    const share = round2((item.lineTotal * rate) / 100);
    if (share <= 0) return;
    taxTotal = round2(taxTotal + share);
    item.unitBasePrice = round6(item.unitBasePrice + share / item.quantity);
    refoldLine(item);
  });
  const roundedSubtotal = round2(orderItems.reduce(
    (sum, i) => sum + i.quantity * (i.unitBasePrice + i.optionsTotal + i.addonsTotal), 0
  ));
  const roundedDiscount = round2(
    roundedSubtotal - orderItems.reduce((sum, i) => sum + i.lineTotal, 0)
  );
  const grandTotal = round2(Math.max(0, roundedSubtotal - roundedDiscount + deliveryFee));

  return {
    items: orderItems,
    subtotal: roundedSubtotal,
    discountTotal: roundedDiscount,
    deliveryFee,
    grandTotal,
    taxTotal,
    itemDiscountTotal,
  };
}
