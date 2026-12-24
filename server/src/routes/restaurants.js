import { Router } from 'express';
import { requireUser } from '../middleware/auth.js';
import { searchSchema } from '../schemas.js';

const NUMBERS = ['max_price', 'min_rating', 'max_eta_minutes', 'min_spice', 'max_spice', 'limit'];

/** Query strings are always text, so convert them before the shared schema checks them. */
function readFilters(query) {
  const filters = { ...query };
  for (const key of NUMBERS) {
    // Number('') is 0, so an empty value is left as text for the schema to refuse.
    if (filters[key]) filters[key] = Number(filters[key]);
  }
  if (['true', 'false'].includes(filters.veg_only)) filters.veg_only = filters.veg_only === 'true';
  if (typeof filters.exclude_allergens === 'string') filters.exclude_allergens = filters.exclude_allergens.split(',');
  return filters;
}

export function restaurantRoutes({ catalogueService, tokenService }) {
  const router = Router();
  router.use(requireUser(tokenService));
  router.get('/', async (req, res) => {
    res.json(await catalogueService.search(req.user, searchSchema.parse(readFilters(req.query))));
  });
  router.get('/:id/menu', async (req, res) => {
    res.json(await catalogueService.getMenu(req.user, req.params.id));
  });
  return router;
}
