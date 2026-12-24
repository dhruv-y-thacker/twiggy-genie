// What each tool returns. Clients see these as JSON Schemas.
import { z } from 'zod';
import { ALL_STATUSES } from '../domain/lifecycle.js';

const dish = z.object({
  id: z.string(),
  name: z.string(),
  veg_type: z.enum(['veg', 'egg', 'nonveg']),
  jain_friendly: z.boolean(),
  spice_level: z.number(),
  allergens: z.array(z.string()),
  price: z.number(),
  prep_minutes: z.number(),
  rating: z.number(),
  eta_minutes: z.number().nullable(),
});

const restaurant = z.object({
  id: z.string(),
  name: z.string(),
  city: z.string(),
  cuisine: z.string(),
  description: z.string(),
  rating: z.number(),
  price_band: z.number(),
  open_hours: z.string(),
  is_open: z.boolean(),
  distance_km: z.number(),
});

const item = z.object({
  dish_id: z.string(),
  name: z.string(),
  quantity: z.number(),
  price: z.number(),
  line_total: z.number(),
});

export const searchOutput = z.object({
  total_restaurants: z.number(),
  total_dishes: z.number(),
  excluded: z
    .object({ allergen: z.number(), diet: z.number(), closed: z.number() })
    .describe('Dishes that matched but cannot be ordered, by reason.'),
  restaurants: z.array(restaurant.extend({ matching_dish_count: z.number(), dishes: z.array(dish) })),
});

export const menuOutput = z.object({
  restaurant: restaurant.extend({ delivers_to_you: z.boolean(), can_order: z.boolean() }),
  dishes: z.array(dish.extend({ allowed: z.boolean(), blocked_reasons: z.array(z.string()) })),
});

export const cartOutput = z.object({
  restaurant: z.object({ id: z.string(), name: z.string(), cuisine: z.string() }).nullable(),
  items: z.array(item),
  total: z.number(),
  eta_minutes: z.number().nullable(),
  budget: z.number(),
  over_budget: z.boolean(),
  warnings: z.array(z.string()),
});

export const previewOutput = cartOutput.extend({
  confirmation_id: z.string(),
  expires_at: z.string(),
  delivery_address: z.string(),
  needs_second_confirmation: z.boolean(),
});

export const orderOutput = z.object({
  order_id: z.string(),
  status: z.enum(ALL_STATUSES),
  restaurant: z.object({ id: z.string(), name: z.string() }),
  items: z.array(item),
  total: z.number(),
  eta_minutes: z.number(),
  delivery_address: z.string(),
  history: z.array(z.object({ status: z.string(), at: z.string() })),
  can_cancel: z.boolean(),
});
