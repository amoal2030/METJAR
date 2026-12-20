import { OrderStatus } from '../types/metjar';

/**
 * Order lifecycle transitions, shared by the dashboard UI, the service
 * layer and (mirrored) firestore.rules. Terminal states never move;
 * pickup orders never go out for delivery and delivery orders are
 * never "ready for pickup". Cancellation is allowed until the order
 * leaves the branch.
 */
export function allowedOrderTransitions(
  status: OrderStatus,
  fulfillmentType: 'pickup' | 'delivery'
): OrderStatus[] {
  switch (status) {
    case 'new':
      return ['confirming', 'cancelled'];
    case 'confirming':
      return ['preparing', 'cancelled'];
    case 'preparing':
      return [
        fulfillmentType === 'delivery' ? 'out_for_delivery' : 'ready_for_pickup',
        'cancelled',
      ];
    case 'ready_for_pickup':
      return ['completed', 'cancelled'];
    case 'out_for_delivery':
      return ['completed'];
    case 'completed':
    case 'cancelled':
      return [];
  }
}

export function isValidOrderTransition(
  from: OrderStatus,
  to: OrderStatus,
  fulfillmentType: 'pickup' | 'delivery'
): boolean {
  return allowedOrderTransitions(from, fulfillmentType).includes(to);
}
