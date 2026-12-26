import type {
  Branch,
  BranchProductOverride,
  Product,
  ProductAddonGroup,
  ProductOptionGroup,
} from '../types/metjar';
import { primaryBranchId } from './branchAvailability';

/** Product branch scope (محمد 2026-12-26): when adding/editing a
 * product the manager picks ONE branch or ALL branches, and the
 * availability overrides saved must match that choice exactly. */
export type ProductBranchScope = 'all' | string;

export function overridesForProductScope(input: {
  orgId: string;
  productId: string;
  branches: Branch[];
  scope: ProductBranchScope;
  existing: BranchProductOverride[];
  now: string;
}): BranchProductOverride[] {
  const { orgId, productId, branches, scope, existing, now } = input;
  return branches
    .filter((b) => b.orgId === orgId)
    .map((branch) => {
      const prev = existing.find(
        (o) => o.orgId === orgId && o.branchId === branch.id && o.productId === productId
      );
      return {
        id: prev?.id ?? `${branch.id}__${productId}`,
        orgId,
        branchId: branch.id,
        productId,
        isAvailable: scope === 'all' || scope.split(',').includes(branch.id),
        customPrice: prev?.customPrice ?? null,
        updatedAt: now,
      };
    });
}

/** Branches where the product is effectively available (explicit
 * override wins; without one only the primary branch). */
export function productAvailableBranchIds(input: {
  product: Pick<Product, 'id' | 'orgId'>;
  branches: Branch[];
  overrides: BranchProductOverride[];
}): string[] {
  const orgBranches = input.branches.filter((b) => b.orgId === input.product.orgId);
  const primary = primaryBranchId(orgBranches);
  return orgBranches
    .filter((branch) => {
      const override = input.overrides.find(
        (o) =>
          o.orgId === input.product.orgId &&
          o.branchId === branch.id &&
          o.productId === input.product.id
      );
      return override ? override.isAvailable : branch.id === primary;
    })
    .map((b) => b.id);
}

export function productScopeFromAvailability(
  availableBranchIds: string[],
  branches: Branch[]
): ProductBranchScope {
  if (branches.length > 0 && availableBranchIds.length === branches.length) return 'all';
  if (availableBranchIds.length === 0) return '__none__';
  return availableBranchIds.join(',');
}

export function productScopeLabelAr(input: {
  product: Pick<Product, 'id' | 'orgId'>;
  branches: Branch[];
  overrides: BranchProductOverride[];
}): string {
  const orgBranches = input.branches.filter((b) => b.orgId === input.product.orgId);
  if (orgBranches.length <= 1) return orgBranches[0] ? `فرع ${orgBranches[0].name}` : 'كل الفروع';
  const available = productAvailableBranchIds(input);
  if (available.length === orgBranches.length) return 'كل الفروع';
  if (available.length === 0) return 'غير متاح في أي فرع';
  const names = orgBranches.filter((b) => available.includes(b.id)).map((b) => b.name);
  return names.length === 1 ? `فرع ${names[0]} فقط` : `فروع: ${names.join('، ')}`;
}

/** Option/add-on groups imported per product repeat the same group
 * dozens of times («الحجم» × 40). Group identical ones (same name and
 * same choices) into ONE entry showing its values. */
export interface GroupedOptionGroup {
  key: string;
  name: string;
  valuesLabel: string;
  ids: string[];
  representativeId: string;
  mergedCount: number;
}

const norm = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

export function groupOptionGroups(groups: ProductOptionGroup[]): GroupedOptionGroup[] {
  const byKey = new Map<string, GroupedOptionGroup>();
  for (const g of groups) {
    const values = g.choices.map((c) => `${norm(c.label)}:${c.priceDelta}`).join('|');
    const key = `${norm(g.name)}::${values}::${g.minSelect}::${g.maxSelect}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.ids.push(g.id);
      existing.mergedCount += 1;
    } else {
      byKey.set(key, {
        key,
        name: g.name.trim(),
        valuesLabel: g.choices.map((c) => c.label.trim()).filter(Boolean).join(' / '),
        ids: [g.id],
        representativeId: g.id,
        mergedCount: 1,
      });
    }
  }
  return [...byKey.values()];
}

export function groupAddonGroups(groups: ProductAddonGroup[]): GroupedOptionGroup[] {
  const byKey = new Map<string, GroupedOptionGroup>();
  for (const g of groups) {
    const values = g.items.map((c) => `${norm(c.label)}:${c.price}`).join('|');
    const key = `${norm(g.name)}::${values}::${g.minSelect}::${g.maxSelect}`;
    const existing = byKey.get(key);
    if (existing) {
      existing.ids.push(g.id);
      existing.mergedCount += 1;
    } else {
      byKey.set(key, {
        key,
        name: g.name.trim(),
        valuesLabel: g.items.map((c) => c.label.trim()).filter(Boolean).join(' / '),
        ids: [g.id],
        representativeId: g.id,
        mergedCount: 1,
      });
    }
  }
  return [...byKey.values()];
}
