import type { Branch, BranchProductOverride, Product } from '../types/metjar';

/** The first branch (earliest created) is the included branch whose
 * catalog is the products themselves. Every extra branch starts EMPTY:
 * a product shows there only with an explicit available override
 * (sync/enable), never by default (محمد 2026-12-26). */
export function primaryBranchId(branches: Branch[]): string | null {
  if (branches.length === 0) return null;
  return [...branches].sort((a, b) =>
    a.createdAt === b.createdAt ? a.id.localeCompare(b.id) : a.createdAt.localeCompare(b.createdAt)
  )[0].id;
}

export function isProductAvailableInBranch(input: {
  product: Pick<Product, 'id' | 'orgId' | 'isAvailable' | 'isVisibleInStore'>;
  branchId: string;
  branches: Branch[];
  overrides: BranchProductOverride[];
}): boolean {
  const { product, branchId, branches, overrides } = input;
  if (!product.isVisibleInStore || !product.isAvailable) return false;
  const override = overrides.find(
    (o) => o.orgId === product.orgId && o.branchId === branchId && o.productId === product.id
  );
  if (override) return override.isAvailable;
  return primaryBranchId(branches.filter((b) => b.orgId === product.orgId)) === branchId;
}
