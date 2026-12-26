import type { Category, Product } from '../types/metjar';
import type { SiteTeamMember } from './siteContent';

/**
 * Hospital catalog = departments + doctors (محمد 2026-12-26): the
 * dashboard «التصنيفات» are the hospital departments and «المنتجات»
 * are its doctors, so a doctor is stored as a catalog item linked to
 * its department (categoryId) with no price. The specialty rides in
 * the description as a trailing marker within the published rules
 * (same pattern as the barcode marker) and is never shown raw.
 * Doctors previously added in «أقسام موقعك» (site content team) are
 * merged into the storefront list, deduplicated by name, so nothing
 * is lost and nobody appears twice; the dashboard «الأطباء» entry
 * wins when both exist.
 */

const SPECIALTY_MARKER = /\s*\[specialty:([^\]]{1,80})\]\s*$/;

export function doctorSpecialty(description: string | null | undefined): string {
  return description?.match(SPECIALTY_MARKER)?.[1]?.trim() ?? '';
}

export function stripSpecialtyMarker(description: string | null | undefined): string {
  return (description ?? '').replace(SPECIALTY_MARKER, '').trim();
}

export function withSpecialtyMarker(description: string, specialty: string): string {
  const clean = stripSpecialtyMarker(description);
  const spec = specialty.trim().replace(/[\[\]]/g, '').slice(0, 80);
  if (!spec) return clean;
  return clean ? `${clean} [specialty:${spec}]` : `[specialty:${spec}]`;
}

const nameKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();

/** A catalog item shown as a doctor on the hospital site. */
export function productAsDoctor(product: Product, categories: Category[]): SiteTeamMember {
  const department = categories.find((c) => c.id === product.categoryId)?.name ?? '';
  return {
    name: product.name,
    role: doctorSpecialty(product.description) || department,
    department,
    bio: stripSpecialtyMarker(product.description),
    imageUrl: product.imageDataUrl ?? '',
  };
}

/**
 * Storefront doctors: visible catalog doctors first, then any doctor
 * still only in «أقسام موقعك» team content, deduplicated by name.
 */
export function mergeDoctors(
  products: Product[],
  categories: Category[],
  siteTeam: SiteTeamMember[]
): SiteTeamMember[] {
  const seen = new Set<string>();
  const out: SiteTeamMember[] = [];
  for (const product of products) {
    if (!product.isVisibleInStore || !product.isAvailable || !product.name.trim()) continue;
    const dept = categories.find((c) => c.id === product.categoryId);
    if (!dept || dept.isVisible === false) continue;
    const key = nameKey(product.name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(productAsDoctor(product, categories));
  }
  for (const member of siteTeam) {
    if (!member.name.trim()) continue;
    const key = nameKey(member.name);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(member);
  }
  return out;
}
