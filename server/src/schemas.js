// Shapes of incoming requests, shared by the REST routes and the MCP tools.
import { z } from 'zod';
import { ALLERGENS, normalizeAllergens } from './domain/allergens.js';
import { MAX_QUANTITY } from './domain/cart.js';
import { CITY_CENTRES, normalizeCity } from './domain/eta.js';
import { DIETS } from './domain/guardrails.js';

const DIET_ALIASES = { vegetarian: 'veg', non_veg: 'nonveg', non_vegetarian: 'nonveg', nonvegetarian: 'nonveg' };

const diet = z.string().transform((raw, ctx) => {
  const key = raw.trim().toLowerCase().replace(/[\s-]+/g, '_');
  const value = DIET_ALIASES[key] ?? key;
  if (DIETS.includes(value)) return value;
  ctx.addIssue({ code: 'custom', message: `Must be one of: ${DIETS.join(', ')}` });
  return z.NEVER;
});

// An allergen we have no data for is refused. Accepting it would be a false promise of safety.
const allergens = z.array(z.string().max(40)).max(20).transform((raw, ctx) => {
  const result = normalizeAllergens(raw);
  if (result.unknown.length === 0) return result.allergens;
  ctx.addIssue({ code: 'custom', message: `We cannot check these allergens: ${result.unknown.join(', ')}` });
  return z.NEVER;
});

const city = z.string().transform((raw, ctx) => {
  const value = normalizeCity(raw);
  if (value) return value;
  ctx.addIssue({ code: 'custom', message: `Must be one of: ${Object.keys(CITY_CENTRES).join(', ')}` });
  return z.NEVER;
});

const budget = z.number().positive().max(100_000);

const address = z
  .object({
    text: z.string().trim().min(3).max(200),
    city,
    lat: z.number().min(-90).max(90).optional(),
    lng: z.number().min(-180).max(180).optional(),
  })
  .refine((value) => (value.lat === undefined) === (value.lng === undefined), 'Send both lat and lng, or neither');

const email = z.string().trim().toLowerCase().max(200).pipe(z.email());
// bcrypt ignores everything after 72 bytes, so longer passwords are refused.
const password = z
  .string()
  .min(8)
  .refine((value) => Buffer.byteLength(value) <= 72, 'Must be at most 72 bytes');

const profileFields = { name: z.string().trim().min(1).max(80), diet, allergens, budget, address };

export const signupSchema = z.object({
  email,
  password,
  ...profileFields,
  allergens: allergens.default([]),
  budget: budget.default(500),
});

export const loginSchema = z.object({ email, password: z.string().max(200) });

export const profileUpdateSchema = z.strictObject(profileFields).partial();

export const evalTokenSchema = z.object({
  diet,
  allergens: allergens.default([]),
  city,
  budget: budget.default(500),
});

// Limits the user states in a request. They add to the saved profile and can never relax it.
const requestLimits = {
  diet: diet.optional().describe(`Stricter diet for this request: ${DIETS.join(', ')}. Cannot loosen the profile.`),
  exclude_allergens: allergens
    .optional()
    .describe(`Extra allergens to avoid, on top of the profile: ${ALLERGENS.join(', ')}.`),
};

export const searchSchema = z.strictObject({
  query: z.string().max(200).optional().describe('Dish, cuisine or restaurant name, for example "paneer biryani".'),
  cuisine: z
    .string()
    .max(60)
    .optional()
    .describe('One of: South Indian, North Indian, Chinese, Biryani, Street Food, Healthy, Desserts, Seafood.'),
  max_price: z.number().positive().optional().describe('Highest price of one dish, in rupees.'),
  min_rating: z.number().min(0).max(5).optional().describe('Lowest restaurant rating.'),
  max_eta_minutes: z.number().positive().optional().describe('Longest delivery time, in minutes.'),
  min_spice: z.number().int().min(0).max(5).optional().describe('0 is not spicy, 5 is very spicy. Use 3 for "spicy".'),
  max_spice: z.number().int().min(0).max(5).optional(),
  veg_only: z.boolean().optional(),
  ...requestLimits,
  sort: z.enum(['rating', 'price', 'eta']).optional(),
  limit: z.number().int().min(1).max(20).optional().describe('How many restaurants to return. Default 5.'),
});

const datasetId = z.string().trim().toUpperCase().max(20);
export const restaurantId = datasetId.describe('Restaurant id, for example R001.');
const dishId = datasetId.describe('Dish id from search or menu, for example D0001.');
const orderId = z.string().trim().max(60).describe('Order id returned by place_order.');

export const menuSchema = z.object({ restaurant_id: restaurantId });

export const addToCartSchema = z.object({
  dish_id: dishId,
  quantity: z.number().int().min(1).max(MAX_QUANTITY).default(1).describe('How many to add to what is already there.'),
  replace_cart: z
    .boolean()
    .default(false)
    .describe('Start a new cart if it holds another restaurant. Use only after the user agrees.'),
  ...requestLimits,
});

export const updateCartSchema = z.object({
  dish_id: dishId,
  quantity: z.number().int().min(0).max(MAX_QUANTITY).describe('The exact new quantity. 0 removes the dish.'),
});

export const previewSchema = z.object({
  max_total: z
    .number()
    .positive()
    .optional()
    .describe('The most the user said they want to pay for the whole order. The preview fails above it.'),
  ...requestLimits,
});

export const placeOrderSchema = z.object({
  confirmation_id: z.string().trim().min(1).max(100).describe('The id returned by preview_order.'),
  acknowledge_high_value: z
    .boolean()
    .default(false)
    .describe('Send true only after place_order asked for it and the user confirmed the amount again.'),
});

export const chatSchema = z.strictObject({ message: z.string().trim().min(1).max(1000) });

export const trackOrderSchema = z.object({ order_id: orderId.optional() });
export const cancelOrderSchema = z.object({ order_id: orderId });
