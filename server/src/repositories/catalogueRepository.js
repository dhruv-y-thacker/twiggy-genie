import { Dish } from '../models/Dish.js';
import { Restaurant } from '../models/Restaurant.js';

export function createCatalogueRepository() {
  return {
    async findCity(city) {
      const restaurants = await Restaurant.find({ city }).lean();
      const dishes = await Dish.find({ restaurant_id: { $in: restaurants.map((r) => r._id) } }).lean();
      return { restaurants, dishes };
    },

    async findRestaurant(id) {
      const [restaurant, dishes] = await Promise.all([
        Restaurant.findById(id).lean(),
        Dish.find({ restaurant_id: id }).sort({ _id: 1 }).lean(),
      ]);
      return restaurant ? { restaurant, dishes } : null;
    },

    findRestaurantOnly: (id) => Restaurant.findById(id).lean(),
    findDishes: (ids) => Dish.find({ _id: { $in: ids } }).lean(),
  };
}

/**
 * Same interface as the repository it wraps, but remembers each city for a short time.
 * Search is the busiest endpoint and menus rarely change. Ordering must not rely on this
 * copy: it can be `ttlMs` old, so a restaurant may have closed since.
 */
export function withCityCache(repository, { ttlMs, now = Date.now }) {
  const cache = new Map();
  return {
    ...repository,
    findCity(city) {
      const hit = cache.get(city);
      if (hit && hit.expiresAt > now()) return hit.promise;
      // Storing the promise lets simultaneous requests share one database read.
      const promise = repository.findCity(city);
      cache.set(city, { promise, expiresAt: now() + ttlMs });
      promise.catch(() => cache.delete(city));
      return promise;
    },
  };
}
