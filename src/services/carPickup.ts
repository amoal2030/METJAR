/**
 * Curbside / car pickup (طلبات السيارة), from the Pingloy videos
 * محمد sent 2026-12-31: the customer orders from their car and
 * staff bring the order out — but "كلها كامري، وكلها بيضا", so
 * the order must carry which car. Stored as a readable Arabic
 * note prefix plus a marker, so it works with the published
 * rules (fulfillmentType stays 'pickup', no fee) and staff see
 * the car even in plain note views.
 */
export interface CarDetails {
  /** Car type + color, e.g. «كامري بيضاء». Required. */
  car: string;
  /** Plate letters/numbers, optional. */
  plate: string;
}

const clean = (v: string, max: number) =>
  v.replace(/[[\];|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

export function carPickupNoteSuffix(details: CarDetails): string {
  const car = clean(details.car, 60);
  if (!car) return '';
  const plate = clean(details.plate, 20);
  const label = plate ? `🚗 استلام من السيارة: ${car} · لوحة ${plate}` : `🚗 استلام من السيارة: ${car}`;
  return ` ${label} [car:${car}${plate ? `;${plate}` : ''}]`;
}

export function parseCarPickup(notes: string | null | undefined): CarDetails | null {
  const m = /\[car:([^;\]]+)(?:;([^\]]*))?\]/.exec(notes ?? '');
  if (!m) return null;
  const car = clean(m[1], 60);
  if (!car) return null;
  return { car, plate: clean(m[2] ?? '', 20) };
}

export function carPickupLabel(
  notes: string | null | undefined,
  language: 'ar' | 'en',
): string | null {
  const details = parseCarPickup(notes);
  if (!details) return null;
  return language === 'ar'
    ? `🚗 استلام من السيارة: ${details.car}${details.plate ? ` · لوحة ${details.plate}` : ''} — وصّل الطلب لسيارته`
    : `🚗 Car pickup: ${details.car}${details.plate ? ` · plate ${details.plate}` : ''} — bring the order to their car`;
}
