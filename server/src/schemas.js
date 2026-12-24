// Shapes of incoming requests. Used by the REST routes now and by the MCP tools later.
import { z } from 'zod';
import { normalizeAllergens } from './domain/allergens.js';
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

export const searchSchema = z.strictObject({
  query: z.string().max(200).optional(),
  cuisine: z.string().max(60).optional(),
  max_price: z.number().positive().optional(),
  min_rating: z.number().min(0).max(5).optional(),
  max_eta_minutes: z.number().positive().optional(),
  min_spice: z.number().int().min(0).max(5).optional(),
  max_spice: z.number().int().min(0).max(5).optional(),
  diet: diet.optional(),
  veg_only: z.boolean().optional(),
  exclude_allergens: allergens.optional(),
  sort: z.enum(['rating', 'price', 'eta']).optional(),
  limit: z.number().int().min(1).max(20).optional(),
});
