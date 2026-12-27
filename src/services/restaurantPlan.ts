/**
 * Restaurant plan (محمد 2026-12-27): menu QR, allergens, table
 * booking, branch maps. Everything rides within the published
 * Firestore rules: allergens live in the product description as a
 * trailing marker (same pattern as barcode/specialty, never shown
 * raw), and a table booking is an appointments request whose
 * «doctor» field carries «حجز طاولة — N أشخاص», so it lands in the
 * dashboard «مواعيد وحجز» tab for confirm/cancel with no new rules.
 */

export interface Allergen { id: string; ar: string; en: string; }

export const ALLERGENS: Allergen[] = [
  { id: 'nuts', ar: 'مكسرات', en: 'Nuts' },
  { id: 'peanuts', ar: 'فول سوداني', en: 'Peanuts' },
  { id: 'gluten', ar: 'جلوتين', en: 'Gluten' },
  { id: 'milk', ar: 'حليب', en: 'Milk' },
  { id: 'egg', ar: 'بيض', en: 'Egg' },
  { id: 'soy', ar: 'صويا', en: 'Soy' },
  { id: 'fish', ar: 'سمك', en: 'Fish' },
  { id: 'shellfish', ar: 'قشريات', en: 'Shellfish' },
  { id: 'sesame', ar: 'سمسم', en: 'Sesame' },
  { id: 'mustard', ar: 'خردل', en: 'Mustard' },
];

const ALLERGEN_IDS = new Set(ALLERGENS.map((a) => a.id));
const ALLERGEN_MARKER = /\s*\[allergens:([a-z,]{1,120})\]/;

export function allergenLabel(id: string, language: 'ar' | 'en'): string {
  const found = ALLERGENS.find((a) => a.id === id);
  return found ? (language === 'ar' ? found.ar : found.en) : id;
}

/** Allergen ids stored on a product description (known ids only). */
export function productAllergens(description: string | null | undefined): string[] {
  const raw = description?.match(ALLERGEN_MARKER)?.[1] ?? '';
  return [...new Set(raw.split(',').map((s) => s.trim()).filter((s) => ALLERGEN_IDS.has(s)))];
}

export function stripAllergenMarker(description: string | null | undefined): string {
  return (description ?? '').replace(ALLERGEN_MARKER, '').trim();
}

/** Description with the allergen marker set (other markers preserved
 *  by the caller re-appending them after this, e.g. barcode last). */
export function withAllergenMarker(description: string, allergens: string[]): string {
  const clean = stripAllergenMarker(description);
  const ids = [...new Set(allergens.filter((id) => ALLERGEN_IDS.has(id)))];
  if (ids.length === 0) return clean;
  const marker = `[allergens:${ids.join(',')}]`;
  return clean ? `${clean} ${marker}` : marker;
}

/** Allergens actually present across a catalog (for «بدون…» filters). */
export function catalogAllergens(descriptions: Array<string | null | undefined>): Allergen[] {
  const present = new Set<string>();
  for (const d of descriptions) for (const id of productAllergens(d)) present.add(id);
  return ALLERGENS.filter((a) => present.has(a.id));
}

/** «بدون مكسرات» filter: product passes when it lacks every excluded id. */
export function productWithoutAllergens(
  description: string | null | undefined,
  excluded: string[]
): boolean {
  if (excluded.length === 0) return true;
  const own = productAllergens(description);
  return excluded.every((id) => !own.includes(id));
}

/** Food businesses get allergens + table booking + branch maps. */
export function isFoodBusiness(profileId: string): boolean {
  return profileId === 'restaurant' || profileId === 'buffet' || profileId === 'bakery';
}
export function supportsTableBooking(profileId: string): boolean {
  return profileId === 'restaurant' || profileId === 'buffet';
}

/* ---------------- Table booking ---------------- */

export interface TableBookingInput {
  name: string; phone: string; date: string; time: string;
  guests: number; note: string;
}

export function tableBookingLabel(guests: number): string {
  return `حجز طاولة — ${guests} ${guests === 1 ? 'شخص' : guests === 2 ? 'شخصان' : 'أشخاص'}`;
}

/** Returns an Arabic error message, or '' when the booking is valid. */
export function validateTableBooking(input: TableBookingInput, now = new Date()): string {
  if (input.name.trim().length < 2) return 'اكتب اسمك لحجز الطاولة.';
  if (input.phone.replace(/\D/g, '').length < 9) return 'اكتب رقم جوال صحيحاً للتواصل معك.';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) return 'اختر تاريخ الحجز.';
  if (!/^\d{2}:\d{2}$/.test(input.time)) return 'اختر وقت الحجز.';
  const when = new Date(`${input.date}T${input.time}:00`);
  if (Number.isNaN(when.getTime()) || when.getTime() < now.getTime() - 15 * 60_000) {
    return 'اختر تاريخاً ووقتاً قادمين لحجز الطاولة.';
  }
  if (!Number.isInteger(input.guests) || input.guests < 1 || input.guests > 50) {
    return 'عدد الأشخاص بين 1 و50؛ للحفلات الأكبر تواصل واتساب.';
  }
  return '';
}

export function tableBookingWhatsappLines(
  storeName: string, branchName: string, input: TableBookingInput
): string[] {
  const lines = [
    `حجز طاولة — ${storeName}${branchName ? ` (${branchName})` : ''}`,
    `الاسم: ${input.name.trim()}`,
    `الجوال: ${input.phone.trim()}`,
    `التاريخ: ${input.date} · الوقت: ${input.time}`,
    `عدد الأشخاص: ${input.guests}`,
  ];
  if (input.note.trim()) lines.push(`ملاحظة: ${input.note.trim()}`);
  return lines;
}

/* ---------------- Branch maps ---------------- */

/** Google Maps embed for a branch from its address (or a maps link
 *  the org pasted in site content as fallback). */
export function branchMapEmbedUrl(address: string, fallbackMapUrl = ''): string {
  const q = address.trim() || fallbackMapUrl.trim();
  return q ? `https://www.google.com/maps?q=${encodeURIComponent(q)}&output=embed` : '';
}

/** Directions link opening Google Maps navigation to the branch. */
export function branchDirectionsUrl(address: string, fallbackMapUrl = ''): string {
  const q = address.trim();
  if (q) return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(q)}`;
  return fallbackMapUrl.trim();
}

/** wa.me number from a branch phone (Saudi mobile normalized;
 *  landlines return '' so callers fall back to a call). */
export function whatsappNumberForPhone(phone: string | null | undefined): string {
  let digits = (phone ?? '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0') && digits.length === 10) digits = `966${digits.slice(1)}`;
  else if (digits.startsWith('5') && digits.length === 9) digits = `966${digits}`;
  if (digits.startsWith('966')) return /^9665\d{8}$/.test(digits) ? digits : '';
  return digits.length >= 10 ? digits : '';
}
