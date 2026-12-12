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

export interface PricedProductResult {
  effectiveBasePrice: number;
  discountedPrice: number;
  discountPerUnit: number;
  appliedOffer: Offer | null;
  isAvailableInBranch: boolean;
}

export function isOfferCurrentlyValid(offer: Offer, branchId?: string, now = new Date()): boolean {
  if (!offer.isActive) return false;
  if (offer.startDate) {
    const start = new Date(offer.startDate);
    if (!Number.isNaN(start.getTime()) && now < start) return false;
  }
  if (offer.endDate) {
    const end = new Date(offer.endDate);
    // Include entire end date day if date-only string
    if (offer.endDate.length === 10) {
      end.setHours(23, 59, 59, 999);
    }
    if (!Number.isNaN(end.getTime()) && now > end) return false;
  }
  if (branchId && offer.branchIds.length > 0 && !offer.branchIds.includes(branchId)) {
    return false;
  }
  return true;
}

export function computeProductBranchPricing(params: {
  product: Product;
  branchId: string;
  overrides: BranchProductOverride[];
  offers: Offer[];
  now?: Date;
}): PricedProductResult {
  const { product, branchId, overrides, offers, now = new Date() } = params;
  const override = overrides.find(
    (o) => o.orgId === product.orgId && o.branchId === branchId && o.productId === product.id
  );

  const isAvailableInBranch =
    product.isVisibleInStore &&
    product.isAvailable &&
    (override ? override.isAvailable : true);

  const effectiveBasePrice =
    override && override.customPrice !== null && override.customPrice >= 0
      ? override.customPrice
      : product.basePrice;

  let bestDiscountedPrice = effectiveBasePrice;
  let bestOffer: Offer | null = null;

  for (const offer of offers) {
    if (offer.orgId !== product.orgId) continue;
    if (!isOfferCurrentlyValid(offer, branchId, now)) continue;
    const appliesToProduct =
      offer.scopeType === 'all_products' ||
      ((offer.scopeType === 'product' || offer.scopeType === 'products_group') &&
        offer.productIds.includes(product.id));

    if (!appliesToProduct) continue;

    let candidatePrice = effectiveBasePrice;
    if (offer.discountType === 'percentage') {
      const pct = Math.max(0, Math.min(100, offer.discountValue));
      candidatePrice = effectiveBasePrice * (1 - pct / 100);
    } else if (offer.discountType === 'fixed') {
      candidatePrice = Math.max(0, effectiveBasePrice - Math.max(0, offer.discountValue));
    } else if (offer.discountType === 'special_price') {
      candidatePrice = Math.max(0, Math.min(effectiveBasePrice, offer.discountValue));
    }

    if (candidatePrice < bestDiscountedPrice) {
      bestDiscountedPrice = candidatePrice;
      bestOffer = offer;
    }
  }

  const roundedBase = Number(effectiveBasePrice.toFixed(2));
  const roundedDiscounted = Number(bestDiscountedPrice.toFixed(2));
  const discountPerUnit = Number(Math.max(0, roundedBase - roundedDiscounted).toFixed(2));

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
  selectedOptionChoices: Record<string, string>; // optionGroupId -> choiceId
  selectedAddonIds: Record<string, string[]>; // addonGroupId -> itemIds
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
}): {
  items: OrderItem[];
  subtotal: number;
  discountTotal: number;
  deliveryFee: number;
  grandTotal: number;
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
  let subtotal = 0;
  let discountTotal = 0;

  for (const input of cartItems) {
    const qty = Math.max(1, Math.floor(input.quantity));
    const product = products.find((p) => p.id === input.productId && p.orgId === orgId);
    if (!product) {
      throw new Error(`Product not found in organization catalog: ${input.productId}`);
    }

    const priced = computeProductBranchPricing({
      product,
      branchId: branch.id,
      overrides,
      offers,
    });

    if (!priced.isAvailableInBranch) {
      throw new Error(`Product "${product.name}" is currently unavailable in branch "${branch.name}".`);
    }

    const selectedOptions: OrderSelectedOption[] = [];
    let optionsTotal = 0;
    for (const groupId of product.optionGroupIds) {
      const group = optionGroups.find((g) => g.id === groupId && g.orgId === orgId);
      if (!group) continue;
      const choiceId = input.selectedOptionChoices[groupId];
      const choice = group.choices.find((c) => c.id === choiceId);
      if (group.required && !choice) {
        throw new Error(`Missing required option "${group.name}" for "${product.name}".`);
      }
      if (choice) {
        selectedOptions.push({
          groupName: group.name,
          choiceLabel: choice.label,
          priceDelta: Number(choice.priceDelta.toFixed(2)),
        });
        optionsTotal += choice.priceDelta;
      }
    }

    const selectedAddons: OrderSelectedAddon[] = [];
    let addonsTotal = 0;
    for (const groupId of product.addonGroupIds) {
      const group = addonGroups.find((g) => g.id === groupId && g.orgId === orgId);
      if (!group) continue;
      const chosenIds = input.selectedAddonIds[groupId] ?? [];
      const cappedIds = group.maxSelect > 0 ? chosenIds.slice(0, group.maxSelect) : chosenIds;
      for (const itemId of cappedIds) {
        const addonItem = group.items.find((i) => i.id === itemId);
        if (addonItem) {
          selectedAddons.push({
            groupName: group.name,
            itemLabel: addonItem.label,
            price: Number(addonItem.price.toFixed(2)),
          });
          addonsTotal += addonItem.price;
        }
      }
    }

    const unitPreDiscount = priced.effectiveBasePrice + optionsTotal + addonsTotal;
    const unitFinal = Math.max(0, unitPreDiscount - priced.discountPerUnit);
    const lineTotal = Number((unitFinal * qty).toFixed(2));

    subtotal += unitPreDiscount * qty;
    discountTotal += priced.discountPerUnit * qty;

    orderItems.push({
      productId: product.id,
      productName: product.name,
      quantity: qty,
      unitBasePrice: priced.effectiveBasePrice,
      optionsTotal: Number(optionsTotal.toFixed(2)),
      addonsTotal: Number(addonsTotal.toFixed(2)),
      discountPerUnit: priced.discountPerUnit,
      lineTotal,
      selectedOptions,
      selectedAddons,
    });
  }

  if (orderItems.length === 0) {
    throw new Error('Cannot submit an empty order.');
  }

  if (fulfillmentType === 'delivery' && !branch.supportsDelivery) {
    throw new Error(`Branch "${branch.name}" does not support delivery.`);
  }
  if (fulfillmentType === 'pickup' && !branch.supportsPickup) {
    throw new Error(`Branch "${branch.name}" does not support pickup.`);
  }

  const deliveryFee = fulfillmentType === 'delivery' ? Number(Math.max(0, branch.deliveryFee).toFixed(2)) : 0;
  const roundedSubtotal = Number(subtotal.toFixed(2));
  const roundedDiscount = Number(discountTotal.toFixed(2));
  const grandTotal = Number(Math.max(0, roundedSubtotal - roundedDiscount + deliveryFee).toFixed(2));

  return {
    items: orderItems,
    subtotal: roundedSubtotal,
    discountTotal: roundedDiscount,
    deliveryFee,
    grandTotal,
  };
}
