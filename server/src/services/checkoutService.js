import { randomBytes } from 'node:crypto';
import { describeCart, EMPTY_CART } from '../domain/cart.js';
import { orderProblems } from '../domain/guardrails.js';
import { startOrder } from '../domain/lifecycle.js';
import { AppError } from '../errors.js';
import { readLimits, throwIfBlocked } from './cartService.js';
import { presentOrder } from './orderService.js';

export const CONFIRMATION_LIFE_MS = 10 * 60 * 1000;
export const HIGH_VALUE_LIMIT = 2000;

const randomId = (prefix) => `${prefix}_${randomBytes(16).toString('hex')}`;

export function createCheckoutService({ cartService, carts, confirmations, orders, stageMs }) {
  /** Runs every safety rule on the current cart. Used by preview and again by place. */
  async function checkCart(user, limits) {
    const { cart, restaurant, dishes } = await cartService.load(user);
    if (cart.items.length === 0) throw new AppError(409, 'EMPTY_CART', 'The cart is empty.');
    throwIfBlocked(orderProblems({ restaurant, dishes, user, limits }));
    return { cart, summary: describeCart({ cart, restaurant, dishes, user }) };
  }

  async function alreadyOrdered(userId, confirmationId) {
    const order = await orders.findByConfirmation(userId, confirmationId);
    if (!order) return null;
    return new AppError(409, 'CONFIRMATION_USED', `This confirmation was already used for order ${order._id}.`, {
      order_id: order._id,
    });
  }

  return {
    async preview(user, { max_total: maxTotal, ...request }) {
      const limits = readLimits(request);
      const { cart, summary } = await checkCart(user, limits);
      if (maxTotal !== undefined && summary.total > maxTotal) {
        throw new AppError(422, 'OVER_MAX_TOTAL', `The total is ₹${summary.total}, above the limit of ₹${maxTotal}.`, {
          total: summary.total,
          max_total: maxTotal,
        });
      }

      const expiresAt = new Date(Date.now() + CONFIRMATION_LIFE_MS);
      const id = randomId('conf');
      await confirmations.create({
        _id: id,
        userId: user._id,
        cartVersion: cart.version,
        restaurantId: summary.restaurant.id,
        restaurantName: summary.restaurant.name,
        items: summary.items,
        total: summary.total,
        etaMinutes: summary.eta_minutes,
        address: user.address,
        limits,
        expiresAt,
      });
      return {
        confirmation_id: id,
        expires_at: expiresAt.toISOString(),
        ...summary,
        delivery_address: `${user.address.text}, ${user.address.city}`,
        needs_second_confirmation: summary.total > HIGH_VALUE_LIMIT,
      };
    },

    async place(user, { confirmation_id: confirmationId, acknowledge_high_value: acknowledged }) {
      const confirmation = await confirmations.findOwned(user._id, confirmationId);
      if (!confirmation) {
        throw new AppError(404, 'CONFIRMATION_INVALID', 'Unknown confirmation id. Call preview_order first.');
      }
      const used = await alreadyOrdered(user._id, confirmationId);
      if (used) throw used;
      if (confirmation.expiresAt <= new Date()) {
        throw new AppError(410, 'CONFIRMATION_EXPIRED', 'This confirmation has expired. Call preview_order again.');
      }

      const cartChanged = new AppError(409, 'CART_CHANGED', 'The order changed after the preview. Call preview_order again.');
      const { cart, summary } = await checkCart(user, confirmation.limits).catch((error) => {
        throw error.code === 'EMPTY_CART' ? cartChanged : error;
      });
      const addressMoved = ['text', 'city', 'lat', 'lng'].some((key) => confirmation.address[key] !== user.address[key]);
      if (cart.version !== confirmation.cartVersion || summary.total !== confirmation.total || addressMoved) throw cartChanged;

      // The first attempt is always refused, so an assistant cannot acknowledge before the user is asked.
      if (confirmation.total > HIGH_VALUE_LIMIT && !(confirmation.highValueAskedAt && acknowledged)) {
        await confirmations.markHighValueAsked(confirmationId);
        throw new AppError(
          409,
          'HIGH_VALUE_CONFIRMATION_REQUIRED',
          `The total is ₹${confirmation.total}, above ₹${HIGH_VALUE_LIMIT}. Ask the user to confirm this amount again, ` +
            'then call place_order with acknowledge_high_value: true.',
          { total: confirmation.total },
        );
      }

      // Creating the order is also what uses up the confirmation: unique indexes allow it once.
      const order = await orders.create({
        _id: randomId('ord'),
        userId: user._id,
        confirmationId,
        cartVersion: confirmation.cartVersion,
        restaurantId: confirmation.restaurantId,
        restaurantName: confirmation.restaurantName,
        items: confirmation.items,
        total: confirmation.total,
        etaMinutes: confirmation.etaMinutes,
        address: confirmation.address,
        ...startOrder(new Date(), stageMs),
      });

      // Empties the cart only if it is still the one that was ordered. Runs even when the order already
      // existed, which repairs a cart left full by a crash right after the order was created.
      await carts.replace(user._id, confirmation.cartVersion, EMPTY_CART);
      if (!order) throw (await alreadyOrdered(user._id, confirmationId)) ?? cartChanged;
      return presentOrder(order);
    },
  };
}
