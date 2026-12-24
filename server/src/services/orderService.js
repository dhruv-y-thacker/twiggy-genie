import { CANCELLABLE, catchUp } from '../domain/lifecycle.js';
import { AppError } from '../errors.js';

const RECENT_ORDERS = 20;
const BATCH_SIZE = 200;

export function presentOrder(order) {
  return {
    order_id: order._id,
    status: order.status,
    restaurant: { id: order.restaurantId, name: order.restaurantName },
    items: order.items,
    total: order.total,
    eta_minutes: order.etaMinutes,
    delivery_address: `${order.address.text}, ${order.address.city}`,
    history: order.history.map(({ status, at }) => ({ status, at: at.toISOString() })),
    can_cancel: CANCELLABLE.includes(order.status),
  };
}

export function createOrderService({ orders, stageMs }) {
  /** Applies any overdue steps. If something else moved the order first, returns that newer state. */
  async function refresh(order) {
    const due = catchUp(order, new Date(), stageMs);
    if (!due) return order;
    return (await orders.changeStatus(order._id, [order.status], due)) ?? orders.findOwned(order.userId, order._id);
  }

  async function findCurrent(user, orderId) {
    const order = orderId ? await orders.findOwned(user._id, orderId) : (await orders.findRecent(user._id, 1))[0];
    if (!order) throw new AppError(404, 'NOT_FOUND', orderId ? `You have no order ${orderId}.` : 'You have no orders yet.');
    return refresh(order);
  }

  return {
    /** Without an id, tracks the latest order. */
    track: async (user, orderId) => presentOrder(await findCurrent(user, orderId)),

    async list(user) {
      const recent = await orders.findRecent(user._id, RECENT_ORDERS);
      return (await Promise.all(recent.map(refresh))).map(presentOrder);
    },

    async cancel(user, orderId) {
      const order = await findCurrent(user, orderId);
      const now = new Date();
      const cancelled = await orders.changeStatus(order._id, CANCELLABLE, {
        status: 'CANCELLED',
        nextStatusAt: null,
        steps: [{ status: 'CANCELLED', at: now }],
      });
      if (!cancelled) {
        const { status } = await orders.findOwned(user._id, order._id);
        throw new AppError(409, 'NOT_CANCELLABLE', `This order is ${status} and can no longer be cancelled.`, { status });
      }
      return presentOrder(cancelled);
    },

    /** One simulator tick: moves every order that is due. */
    async advanceDue() {
      const due = await orders.findDue(new Date(), BATCH_SIZE);
      await Promise.all(due.map(refresh));
    },
  };
}
