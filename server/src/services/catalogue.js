import { dishProblems } from '../domain/guardrails.js';
import { etaMinutes } from '../domain/eta.js';
import { presentDish, presentRestaurant, searchCatalogue } from '../domain/search.js';
import { AppError } from '../errors.js';
import { Dish } from '../models/Dish.js';
import { Restaurant } from '../models/Restaurant.js';

export async function searchRestaurants(user, filters) {
  // One city is 20 restaurants and 500 dishes, so filtering in memory is quick and easy to test.
  const restaurants = await Restaurant.find({ city: user.address.city }).lean();
  const dishes = await Dish.find({ restaurant_id: { $in: restaurants.map((r) => r._id) } }).lean();
  return searchCatalogue({ restaurants, dishes, profile: user, address: user.address, filters });
}

/** Shows every dish and says which ones this user may order, and why not. */
export async function getMenu(user, restaurantId) {
  const [restaurant, dishes] = await Promise.all([
    Restaurant.findById(restaurantId).lean(),
    Dish.find({ restaurant_id: restaurantId }).sort({ _id: 1 }).lean(),
  ]);
  if (!restaurant) throw new AppError(404, 'NOT_FOUND', `There is no restaurant ${restaurantId}.`);

  const delivers = restaurant.city === user.address.city;
  return {
    restaurant: {
      ...presentRestaurant(restaurant, user.address),
      delivers_to_you: delivers,
      can_order: delivers && restaurant.is_open,
    },
    dishes: dishes.map((dish) => {
      const problems = dishProblems(dish, user);
      return {
        ...presentDish(dish, delivers ? etaMinutes([dish], restaurant, user.address) : null),
        allowed: problems.length === 0,
        blocked_reasons: problems.map((problem) => problem.message),
      };
    }),
  };
}
