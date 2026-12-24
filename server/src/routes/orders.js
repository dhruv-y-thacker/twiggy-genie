import { Router } from 'express';
import { requireUser } from '../middleware/auth.js';
import { placeOrderSchema, previewSchema } from '../schemas.js';

export function orderRoutes({ checkoutService, orderService, tokenService }) {
  const router = Router();
  router.use(requireUser(tokenService));
  router.post('/preview', async (req, res) => {
    res.json(await checkoutService.preview(req.user, previewSchema.parse(req.body ?? {})));
  });
  router.post('/', async (req, res) => {
    res.status(201).json(await checkoutService.place(req.user, placeOrderSchema.parse(req.body)));
  });
  router.get('/', async (req, res) => res.json({ orders: await orderService.list(req.user) }));
  router.get('/:id', async (req, res) => res.json(await orderService.track(req.user, req.params.id)));
  router.post('/:id/cancel', async (req, res) => res.json(await orderService.cancel(req.user, req.params.id)));
  return router;
}
