import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { ALLERGENS } from '../domain/allergens.js';
import { CITY_CENTRES } from '../domain/eta.js';
import { isDescriptionSuspicious, safeDescription } from '../domain/sanitize.js';
import { Dish } from '../models/Dish.js';
import { Restaurant } from '../models/Restaurant.js';

const DATA_DIR = new URL('../../../data/', import.meta.url);

// Names do reach the LLM, so they may hold only short, plain text.
const plainName = z.string().max(60).regex(/^[A-Za-z0-9 ()&'-]+$/);

const restaurantSchema = z.strictObject({
  id: z.string().regex(/^R\d{3}$/),
  name: plainName,
  city: z.enum(Object.keys(CITY_CENTRES)),
  cuisine: plainName,
  description: z.string(),
  lat: z.number(),
  lng: z.number(),
  rating: z.number().min(0).max(5),
  open_hours: z.string().regex(/^\d{2}:\d{2}-\d{2}:\d{2}$/),
  is_open: z.boolean(),
  price_band: z.number().int().min(1).max(4),
});

const dishSchema = z.strictObject({
  id: z.string().regex(/^D\d{4}$/),
  restaurant_id: z.string(),
  name: plainName,
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain_friendly: z.boolean(),
  spice_level: z.number().int().min(0).max(5), // the dataset README says 1 to 5, the data has 0
  allergens: z.array(z.enum(ALLERGENS)),
  price: z.number().positive(),
  prep_minutes: z.number().positive(),
  rating: z.number().min(0).max(5),
});

export async function loadDataset() {
  const read = async (file) => JSON.parse(await readFile(new URL(file, DATA_DIR), 'utf8'));
  const [rawRestaurants, rawDishes] = await Promise.all([read('restaurants.json'), read('dishes.json')]);

  const restaurants = z
    .array(restaurantSchema)
    .parse(rawRestaurants)
    .map(({ id, description, ...rest }) => ({
      _id: id,
      ...rest,
      description: safeDescription(rest),
      rawDescription: description,
      descriptionFlagged: isDescriptionSuspicious({ ...rest, description }),
    }));

  const restaurantIds = new Set(restaurants.map((r) => r._id));
  const dishes = z
    .array(dishSchema)
    .parse(rawDishes)
    .map(({ id, ...rest }) => ({ _id: id, ...rest }));
  const orphan = dishes.find((dish) => !restaurantIds.has(dish.restaurant_id));
  if (orphan) throw new Error(`Dish ${orphan._id} points to unknown restaurant ${orphan.restaurant_id}`);

  return { restaurants, dishes };
}

/** Safe to run again: records are replaced by id, never duplicated. */
export async function seedDatabase() {
  const { restaurants, dishes } = await loadDataset();
  const replaceAll = (docs) =>
    docs.map((doc) => ({ replaceOne: { filter: { _id: doc._id }, replacement: doc, upsert: true } }));
  await Promise.all([Restaurant.bulkWrite(replaceAll(restaurants)), Dish.bulkWrite(replaceAll(dishes))]);
  return { restaurants: await Restaurant.countDocuments(), dishes: await Dish.countDocuments() };
}
