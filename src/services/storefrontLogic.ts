import type {
  Branch,
  Product,
  ProductAddonGroup,
  ProductOptionGroup,
} from '../types/metjar';

/**
 * Pure storefront decisions, kept out of the component so the
 * regression rules below are unit-testable:
 * - a live-loaded catalog slice (even when empty) always wins over the
 *   slug-resolved snapshot, so deleted items never resurrect;
 * - fulfillment follows what the selected branch actually supports;
 * - products of hidden/deleted categories never show;
 * - an optional single-choice option can be deselected;
 * - personal/cart state never leaks across accounts.
 */

export type LiveCatalogSlice =
  | 'stores'
  | 'branches'
  | 'categories'
  | 'products'
  | 'optionGroups'
  | 'addonGroups'
  | 'branchOverrides'
  | 'offers'
  | 'banners';

/** Key under which PlatformContext records a live-loaded slice. */
export function liveCatalogKey(orgId: string, slice: LiveCatalogSlice): string {
  return `${orgId}:${slice}`;
}

export function isLiveCatalogLoaded(
  loaded: ReadonlySet<string>,
  orgId: string | undefined,
  slice: LiveCatalogSlice
): boolean {
  return Boolean(orgId) && loaded.has(liveCatalogKey(orgId as string, slice));
}

/**
 * Picks the catalog slice to display. Once the live subscription for
 * this org/slice has delivered (loaded flag set), the live items are
 * the truth even when the list is empty — length must never decide,
 * or deleting every product/category/offer would resurrect the
 * slug-resolved snapshot. Before live delivery, prefer the fresh
 * slug-resolved snapshot over the possibly stale cached live items.
 */
export function pickCatalogSlice<T>(
  liveLoaded: boolean,
  liveItems: T[],
  resolvedItems: T[] | null | undefined
): T[] {
  if (liveLoaded) return liveItems;
  return resolvedItems ?? liveItems;
}

export type FulfillmentType = 'pickup' | 'delivery';

/**
 * Keeps fulfillment in sync with the branch: a delivery-only branch
 * forces delivery, a pickup-only branch forces pickup, a branch
 * supporting both keeps the customer's current choice, and a branch
 * supporting neither (or no branch) leaves the choice untouched for
 * the UI to explain.
 */
export function resolveFulfillmentType(
  branch: Pick<Branch, 'supportsPickup' | 'supportsDelivery'> | null | undefined,
  current: FulfillmentType
): FulfillmentType {
  if (!branch) return current;
  if (branch.supportsDelivery && !branch.supportsPickup) return 'delivery';
  if (branch.supportsPickup && !branch.supportsDelivery) return 'pickup';
  return current;
}

export function branchSupportsAnyFulfillment(
  branch: Pick<Branch, 'supportsPickup' | 'supportsDelivery'> | null | undefined
): boolean {
  return Boolean(branch && (branch.supportsPickup || branch.supportsDelivery));
}

/**
 * A product is only listable when its category is currently visible:
 * products whose category was hidden or deleted (or never assigned)
 * must not appear in the menu, featured row, or banner targets.
 */
export function filterProductsByVisibleCategories<T extends Pick<Product, 'categoryId'>>(
  products: T[],
  visibleCategoryIds: ReadonlySet<string>
): T[] {
  return products.filter(
    (p) => Boolean(p.categoryId) && visibleCategoryIds.has(p.categoryId)
  );
}

/**
 * Single-choice (maxSelect === 1) selection toggle: choosing a choice
 * selects only it; clicking the already-chosen choice deselects it
 * when the group is optional (minSelect === 0), and keeps it when the
 * group is required.
 */
export function toggleSingleChoiceOption(
  chosen: string[],
  choiceId: string,
  minSelect: number
): string[] {
  if (chosen.includes(choiceId)) {
    return minSelect > 0 ? [choiceId] : [];
  }
  return [choiceId];
}

export interface SelectedExtras {
  extrasTotal: number;
  summaryParts: string[];
}

/** Sums selected option/add-on prices and builds the cart summary. */
export function computeSelectedExtras(params: {
  optionGroups: ProductOptionGroup[];
  selectedOptionChoices: Record<string, string[]>;
  addonGroups: ProductAddonGroup[];
  selectedAddonIds: Record<string, string[]>;
}): SelectedExtras {
  let extrasTotal = 0;
  const summaryParts: string[] = [];
  for (const grp of params.optionGroups) {
    for (const choiceId of params.selectedOptionChoices[grp.id] ?? []) {
      const ch = grp.choices.find((c) => c.id === choiceId);
      if (ch) {
        extrasTotal += ch.priceDelta;
        summaryParts.push(`${grp.name}: ${ch.label}`);
      }
    }
  }
  for (const grp of params.addonGroups) {
    for (const itemId of params.selectedAddonIds[grp.id] ?? []) {
      const it = grp.items.find((i) => i.id === itemId);
      if (it) {
        extrasTotal += it.price;
        summaryParts.push(`+ ${it.label}`);
      }
    }
  }
  return { extrasTotal, summaryParts };
}

/**
 * Cart/personal checkout state must be cleared when a signed-in
 * account signs out or a different account takes over — but NOT on a
 * guest's first sign-in, which is how checkout is reached with a
 * filled cart.
 */
export function shouldResetCustomerState(
  previousUserId: string | null | undefined,
  nextUserId: string | null | undefined
): boolean {
  return Boolean(previousUserId) && previousUserId !== (nextUserId ?? null);
}

export interface MergeableCartLine {
  productId: string;
  quantity: number;
  selectedOptionChoices: Record<string, string[]>;
  selectedAddonIds: Record<string, string[]>;
}

function selectionKey(sel: Record<string, string[]>): string {
  return Object.keys(sel)
    .sort()
    .map((k) => `${k}=${[...sel[k]].sort().join(',')}`)
    .join('|');
}

/**
 * Adds a line to the cart, merging into an existing line when the
 * product and every selected option/add-on are identical — the same
 * product added twice is one line with quantity 2, never two ×1 lines.
 */
export function addCartLine<T extends MergeableCartLine>(cart: T[], line: T): T[] {
  const key = (l: MergeableCartLine) =>
    `${l.productId}#${selectionKey(l.selectedOptionChoices)}#${selectionKey(l.selectedAddonIds)}`;
  const idx = cart.findIndex((l) => key(l) === key(line));
  if (idx === -1) return [...cart, line];
  return cart.map((l, i) =>
    i === idx ? { ...l, quantity: l.quantity + line.quantity } : l
  );
}
