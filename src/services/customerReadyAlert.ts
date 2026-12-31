import type { Order, OrderStatus } from '../types/metjar';
import { safeLocalStorage } from './safeStorage';
import { loyaltyBalance, phoneKey, type PosSettings } from './posPhase3';
import { parseCarPickup } from './carPickup';

/**
 * Customer-side "your order is ready" alert (the pager idea): while
 * the store page is open, a live status change to ready-for-pickup
 * (or out-for-delivery) rings/vibrates/notifies the customer once,
 * so they can wait at their seat instead of at the counter.
 * Pure detection lives here; sound/vibration/Notification are
 * best-effort browser calls in the storefront.
 */
export const READY_ALERT_PREF_KEY = 'metjar_ready_alert_v1';

export function loadReadyAlertPreference(): boolean {
  return safeLocalStorage.get(READY_ALERT_PREF_KEY) !== 'off';
}

export function saveReadyAlertPreference(enabled: boolean): void {
  safeLocalStorage.set(READY_ALERT_PREF_KEY, enabled ? 'on' : 'off');
}

export const READY_STATUSES: OrderStatus[] = ['ready_for_pickup', 'out_for_delivery'];

/**
 * Orders that just became ready: present in the previous snapshot
 * with a non-ready status, ready now. A null previous snapshot
 * (first load / refresh) seeds silently — an order that was
 * already ready before the page opened must not ring.
 */
export function detectReadyTransitions(
  previous: ReadonlyMap<string, OrderStatus> | null,
  orders: Array<Pick<Order, 'id' | 'status'>>
): string[] {
  if (previous === null) return [];
  return orders
    .filter((o) => {
      const before = previous.get(o.id);
      return before !== undefined && !READY_STATUSES.includes(before) && READY_STATUSES.includes(o.status);
    })
    .map((o) => o.id);
}

export function readyAlertTextAr(order: Pick<Order, 'orderNumber' | 'status' | 'branchName'> & { notes?: string }): string {
  if (order.status === 'out_for_delivery') {
    return `طلبك ${order.orderNumber} خرج للتوصيل من فرع ${order.branchName}.`;
  }
  const car = parseCarPickup(order.notes);
  return car
    ? `طلبك ${order.orderNumber} جاهز! خلّك في سيارتك (${car.car}) وبيوصلك لعندك.`
    : `طلبك ${order.orderNumber} جاهز للاستلام من فرع ${order.branchName}. تفضّل للكاشير.`;
}

/* ---------------- Digital loyalty card (customer view) ---------------- */

export interface LoyaltyCardModel {
  phone: string;
  balance: number;
  pendingEarn: number;
  /** SAR value of the current balance at the manager's rate. */
  valueSar: number;
  /** Points still needed before redemption opens (0 = can redeem). */
  pointsToRedeem: number;
  /** Plain phone digits: a cashier scanner/phone camera reads it
   *  straight into the cashier's customer-phone field. */
  qrPayload: string;
}

/**
 * The customer's own loyalty card from their own orders in this
 * store. Null when loyalty is off or no usable phone is known yet
 * (the card appears after their first order with a mobile number).
 */
export function loyaltyCardModel(
  orders: Array<Pick<Order, 'notes' | 'status' | 'customerPhone'>>,
  settings: PosSettings
): LoyaltyCardModel | null {
  if (!settings.loyaltyEnabled) return null;
  const phone = orders.find((o) => phoneKey(o.customerPhone).length >= 9)?.customerPhone ?? '';
  if (phoneKey(phone).length < 9) return null;
  const { balance, pendingEarn } = loyaltyBalance(orders, phone);
  return {
    phone,
    balance,
    pendingEarn,
    valueSar: Math.round(balance * settings.loyaltyRedeemSarPerPoint * 100) / 100,
    pointsToRedeem: Math.max(0, settings.loyaltyMinRedeemPoints - balance),
    qrPayload: phone.replace(/[^0-9]/g, ''),
  };
}
