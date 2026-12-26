/**
 * Business-type profiles (محمد, 2026-12-26): each activity gets its own
 * shape — a buffet has no barcode, a grocery does, a bakery takes custom
 * orders (wedding cake with a name), a hospital books doctors instead of
 * selling products. Organization.businessType is a free string in
 * Firestore (rules allow any 1-100 chars), so profiles resolve from the
 * stored label by keyword, Arabic or English, specific before generic.
 */

export type BusinessTypeId =
  | 'restaurant'
  | 'buffet'
  | 'grocery'
  | 'bakery'
  | 'pharmacy'
  | 'hospital'
  | 'general';

export interface BusinessTypeProfile {
  id: BusinessTypeId;
  labelAr: string;
  labelEn: string;
  /** Barcode field/search — grocery & pharmacy shelves, never a buffet. */
  barcode: boolean;
  /** Custom-order form (cake text/occasion/date) — bakery. */
  customOrder: boolean;
  /** Doctors + appointment booking instead of a product catalog. */
  appointments: boolean;
  /** What the catalog is called for customers. */
  catalogAr: string;
  catalogEn: string;
  featuredAr: string;
  featuredEn: string;
  itemAr: string;
  itemEn: string;
}

export const BUSINESS_TYPE_PROFILES: BusinessTypeProfile[] = [
  {
    id: 'hospital', labelAr: 'مستشفى / عيادات', labelEn: 'Hospital / Clinics',
    barcode: false, customOrder: false, appointments: true,
    catalogAr: 'الأطباء والعيادات', catalogEn: 'Doctors & clinics',
    featuredAr: 'احجز موعدك', featuredEn: 'Book an appointment',
    itemAr: 'طبيب', itemEn: 'Doctor',
  },
  {
    id: 'pharmacy', labelAr: 'صيدلية', labelEn: 'Pharmacy',
    barcode: true, customOrder: false, appointments: false,
    catalogAr: 'الأدوية والمستلزمات', catalogEn: 'Medicine & supplies',
    featuredAr: 'عروض الصيدلية', featuredEn: 'Pharmacy offers',
    itemAr: 'منتج', itemEn: 'Product',
  },
  {
    id: 'bakery', labelAr: 'مخبز / حلويات', labelEn: 'Bakery / Sweets',
    barcode: false, customOrder: true, appointments: false,
    catalogAr: 'المخبوزات والحلويات', catalogEn: 'Bakery & sweets',
    featuredAr: 'الأكثر طلباً', featuredEn: 'Most ordered',
    itemAr: 'منتج', itemEn: 'Product',
  },
  {
    id: 'grocery', labelAr: 'بقالة / سوبرماركت', labelEn: 'Grocery / Supermarket',
    barcode: true, customOrder: false, appointments: false,
    catalogAr: 'منتجات البقالة', catalogEn: 'Grocery products',
    featuredAr: 'عروض اليوم', featuredEn: "Today's offers",
    itemAr: 'منتج', itemEn: 'Product',
  },
  {
    id: 'buffet', labelAr: 'بوفية', labelEn: 'Buffet',
    barcode: false, customOrder: false, appointments: false,
    catalogAr: 'منيو البوفية', catalogEn: 'Buffet menu',
    featuredAr: 'أصناف مميزة', featuredEn: 'Featured items',
    itemAr: 'صنف', itemEn: 'Item',
  },
  {
    id: 'restaurant', labelAr: 'مطعم / مقهى', labelEn: 'Restaurant / Cafe',
    barcode: false, customOrder: false, appointments: false,
    catalogAr: 'منيو المتجر', catalogEn: 'Store menu',
    featuredAr: 'الوجبات المميزة', featuredEn: 'Featured dishes',
    itemAr: 'وجبة', itemEn: 'Dish',
  },
  {
    id: 'general', labelAr: 'متجر عام', labelEn: 'General store',
    barcode: false, customOrder: false, appointments: false,
    catalogAr: 'المنتجات', catalogEn: 'Products',
    featuredAr: 'منتجات مميزة', featuredEn: 'Featured products',
    itemAr: 'منتج', itemEn: 'Product',
  },
];

const KEYWORDS: Array<[BusinessTypeId, string[]]> = [
  ['hospital', ['مستشفى', 'عياد', 'hospital', 'clinic', 'medical']],
  ['pharmacy', ['صيدلي', 'pharmacy']],
  ['bakery', ['مخبز', 'حلويات', 'كيك', 'bakery', 'sweets']],
  ['grocery', ['بقال', 'سوبرماركت', 'سوبر ماركت', 'تموين', 'grocery', 'supermarket']],
  ['buffet', ['بوفية', 'بوفيه', 'buffet']],
  ['restaurant', ['مطعم', 'مقهى', 'كافيه', 'restaurant', 'cafe', 'coffee']],
];

export function resolveBusinessType(businessType: string | null | undefined): BusinessTypeProfile {
  const raw = (businessType ?? '').trim().toLowerCase();
  const byId = BUSINESS_TYPE_PROFILES.find((p) => p.id === raw);
  if (byId) return byId;
  for (const [id, words] of KEYWORDS) {
    if (words.some((w) => raw.includes(w))) {
      return BUSINESS_TYPE_PROFILES.find((p) => p.id === id)!;
    }
  }
  return BUSINESS_TYPE_PROFILES.find((p) => p.id === 'general')!;
}

/**
 * Barcode storage within the currently published Firestore rules:
 * isValidProduct hasOnly() rejects a barcode field, so until محمد
 * approves publishing updated rules the barcode rides in the product
 * description as a trailing marker, parsed back out for display/search
 * and never shown raw to customers. Prepared rules add a real field.
 */
const BARCODE_MARKER = /\s*\[barcode:([0-9A-Za-z-]{3,32})\]\s*$/;

export function productBarcode(description: string | null | undefined): string {
  return description?.match(BARCODE_MARKER)?.[1] ?? '';
}

export function stripBarcodeMarker(description: string | null | undefined): string {
  return (description ?? '').replace(BARCODE_MARKER, '').trim();
}

export function withBarcodeMarker(description: string, barcode: string): string {
  const clean = stripBarcodeMarker(description);
  const code = barcode.trim().replace(/[^0-9A-Za-z-]/g, '').slice(0, 32);
  if (!code) return clean;
  return clean ? `${clean} [barcode:${code}]` : `[barcode:${code}]`;
}

/** Banner branch scope within current rules (no branchIds field yet):
 * targetType 'branch' + targetId = that branch only; anything else = all. */
export function bannerAppliesToBranch(
  banner: { targetType: string; targetId: string },
  branchId: string | null | undefined
): boolean {
  if (banner.targetType !== 'branch' || !banner.targetId) return true;
  return Boolean(branchId) && banner.targetId === branchId;
}

/** Dashboard catalog wording per activity (محمد 2026-12-26): for a
 * hospital the categories ARE the departments and the products ARE
 * the doctors; every other activity keeps products/categories. */
export interface CatalogTerms {
  categoriesAr: string; categoriesEn: string;
  categoryAr: string; categoryEn: string;
  itemsAr: string; itemsEn: string;
  groupAr: string; groupEn: string;
}

export function catalogTerms(profile: BusinessTypeProfile): CatalogTerms {
  if (profile.appointments) {
    return {
      categoriesAr: 'الأقسام', categoriesEn: 'Departments',
      categoryAr: 'قسم', categoryEn: 'Department',
      itemsAr: 'الأطباء', itemsEn: 'Doctors',
      groupAr: 'أطباؤك وأقسامك', groupEn: 'Your Doctors & Departments',
    };
  }
  return {
    categoriesAr: 'التصنيفات', categoriesEn: 'Categories',
    categoryAr: 'تصنيف', categoryEn: 'Category',
    itemsAr: 'المنتجات', itemsEn: 'Products',
    groupAr: 'منتجاتك', groupEn: 'Your Products',
  };
}
