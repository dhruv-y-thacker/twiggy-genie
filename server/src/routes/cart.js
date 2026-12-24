import { Router } from 'express';
import { requireUser } from '../middleware/auth.js';
import { addToCartSchema, updateCartSchema } from '../schemas.js';

export function cartRoutes({ cartService, tokenService }) {
  const router = Router();
  router.use(requireUser(tokenService));
  router.get('/', async (req, res) => res.json(await cartService.view(req.user)));
  router.delete('/', async (req, res) => res.json(await cartService.clear(req.user)));
  router.post('/items', async (req, res) => {
    res.json(await cartService.add(req.user, addToCartSchema.parse(req.body)));
  });
  router.put('/items/:dishId', async (req, res) => {
    const input = updateCartSchema.parse({ ...req.body, dish_id: req.params.dishId });
    res.json(await cartService.setQuantity(req.user, input));
  });
  return router;
}
