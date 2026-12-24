import { addItem, describeCart, EMPTY_CART, setQuantity } from '../domain/cart.js';
import { orderProblems } from '../domain/guardrails.js';
import { AppError } from '../errors.js';

const MAX_ATTEMPTS = 10;

/** Reports the first problem as the error and lists all of them in the details. */
export function throwIfBlocked(problems) {
  if (problems.length === 0) return;
  throw new AppError(422, problems[0].code, problems.map((problem) => problem.message).join(' '), { problems });
}

export function createCartService({ carts, catalogue }) {
  /** The cart with its menu data. Always read fresh, because orders depend on it. */
  async function load(user) {
    const cart = await carts.find(user._id);
    const [restaurant, dishes] = await Promise.all([
      cart.restaurantId ? catalogue.findRestaurantOnly(cart.restaurantId) : null,
      catalogue.findDishes(cart.items.map((item) => item.dishId)),
    ]);
    return { cart, restaurant, dishes };
  }

  async function view(user) {
    return describeCart({ ...(await load(user)), user });
  }

  /** Assistants often call tools in parallel, so a lost race is retried on the new cart. */
  async function change(user, update) {
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const cart = await carts.find(user._id);
      if (await carts.replace(user._id, cart.version, update(cart))) return view(user);
    }
    throw new AppError(409, 'CART_BUSY', 'The cart is being changed elsewhere. Please try again.');
  }

  async function checkDish(user, dishId, limits) {
    const [dish] = await catalogue.findDishes([dishId]);
    if (!dish) throw new AppError(404, 'NOT_FOUND', `There is no dish ${dishId}.`);
    const restaurant = await catalogue.findRestaurantOnly(dish.restaurant_id);
    throwIfBlocked(orderProblems({ restaurant, dishes: [dish], user, limits }));
    return dish;
  }

  return {
    load,
    view,

    async add(user, { dish_id: dishId, quantity, replace_cart: replaceCart, ...request }) {
      const dish = await checkDish(user, dishId, readLimits(request));
      return change(user, (cart) => addItem(cart, { dish, quantity, replaceCart }));
    },

    async setQuantity(user, { dish_id: dishId, quantity }) {
      // Removing is always allowed, even if the dish became unsafe or the restaurant closed.
      if (quantity > 0) await checkDish(user, dishId);
      return change(user, (cart) => setQuantity(cart, { dishId, quantity }));
    },

    clear: (user) => change(user, () => EMPTY_CART),
  };
}

/** Limits stated in a request. They can only add to the profile's own rules. */
export function readLimits({ diet, exclude_allergens: allergens }) {
  return { diet, allergens };
}
