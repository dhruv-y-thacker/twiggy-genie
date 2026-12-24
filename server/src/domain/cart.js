// Pure cart rules. A cart is { restaurantId, items: [{ dishId, quantity }] }.
import { AppError } from '../errors.js';
import { etaMinutes } from './eta.js';

export const MAX_QUANTITY = 50;

export const EMPTY_CART = { restaurantId: null, items: [] };

function checkQuantity(quantity) {
  if (quantity > MAX_QUANTITY) {
    throw new AppError(422, 'QUANTITY_LIMIT', `You can order at most ${MAX_QUANTITY} of one dish.`);
  }
}

export function addItem(cart, { dish, quantity, replaceCart }) {
  const fromElsewhere = cart.items.length > 0 && cart.restaurantId !== dish.restaurant_id;
  if (fromElsewhere && !replaceCart) {
    throw new AppError(
      409,
      'DIFFERENT_RESTAURANT',
      'The cart has dishes from another restaurant. Ask the user, then send replace_cart: true to start a new cart.',
    );
  }
  const items = fromElsewhere ? [] : cart.items;
  const total = quantity + (items.find((item) => item.dishId === dish._id)?.quantity ?? 0);
  checkQuantity(total);

  const others = items.filter((item) => item.dishId !== dish._id);
  return { restaurantId: dish.restaurant_id, items: [...others, { dishId: dish._id, quantity: total }] };
}

/** Sets an exact quantity. Zero removes the dish. */
export function setQuantity(cart, { dishId, quantity }) {
  if (!cart.items.some((item) => item.dishId === dishId)) {
    throw new AppError(404, 'NOT_FOUND', `${dishId} is not in the cart.`);
  }
  checkQuantity(quantity);
  const items = cart.items
    .map((item) => (item.dishId === dishId ? { dishId, quantity } : item))
    .filter((item) => item.quantity > 0);
  return items.length > 0 ? { restaurantId: cart.restaurantId, items } : EMPTY_CART;
}

/** Adds names, prices and delivery time to a cart, for people and assistants to read. */
export function describeCart({ cart, restaurant, dishes, user }) {
  const byId = new Map(dishes.map((dish) => [dish._id, dish]));
  const items = cart.items.map(({ dishId, quantity }) => {
    const { name, price } = byId.get(dishId);
    return { dish_id: dishId, name, quantity, price, line_total: price * quantity };
  });
  const total = items.reduce((sum, item) => sum + item.line_total, 0);
  const overBudget = total > user.budget;

  return {
    restaurant: restaurant ? { id: restaurant._id, name: restaurant.name, cuisine: restaurant.cuisine } : null,
    items,
    total,
    eta_minutes: items.length > 0 ? etaMinutes(dishes, restaurant, user.address) : null,
    budget: user.budget,
    over_budget: overBudget,
    warnings: overBudget ? [`The total of ₹${total} is above the user's usual budget of ₹${user.budget}.`] : [],
  };
}
