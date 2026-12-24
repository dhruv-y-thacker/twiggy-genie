import { etaMinutes } from '../domain/eta.js';
import { dishProblems } from '../domain/guardrails.js';
import { presentDish, presentRestaurant } from '../domain/present.js';
import { searchCatalogue } from '../domain/search.js';
import { AppError } from '../errors.js';

export function createCatalogueService({ catalogue }) {
  return {
    async search(user, filters) {
      // One city is 20 restaurants and 500 dishes, so filtering in memory is quick and easy to test.
      const { restaurants, dishes } = await catalogue.findCity(user.address.city);
      return searchCatalogue({ restaurants, dishes, profile: user, address: user.address, filters });
    },

    /** Shows every dish and says which ones this user may order, and why not. */
    async getMenu(user, restaurantId) {
      const found = await catalogue.findRestaurant(restaurantId);
      if (!found) throw new AppError(404, 'NOT_FOUND', `There is no restaurant ${restaurantId}.`);

      const { restaurant, dishes } = found;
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
    },
  };
}
