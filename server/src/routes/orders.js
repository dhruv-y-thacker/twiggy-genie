import { setTimeout as wait } from 'node:timers/promises';
import { Router } from 'express';
import { requireUser } from '../middleware/auth.js';
import { FINISHED } from '../domain/lifecycle.js';
import { placeOrderSchema, previewSchema } from '../schemas.js';
import { openStream } from './sse.js';

const CHECK_EVERY_MS = 2000;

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
  // Live tracking. Reads the database, not memory, so it is right whichever server moved the order.
  router.get('/:id/events', async (req, res) => {
    let order = await orderService.track(req.user, req.params.id); // a wrong id still gets a normal 404
    const stream = openStream(res);
    stream.send('order', order);
    while (!FINISHED.includes(order.status) && !stream.signal.aborted) {
      await wait(CHECK_EVERY_MS, null, { signal: stream.signal }).catch(() => {});
      if (stream.signal.aborted) break;
      const latest = await orderService.track(req.user, req.params.id);
      if (latest.status !== order.status) stream.send('order', latest);
      order = latest;
    }
    stream.end();
  });
  router.post('/:id/cancel', async (req, res) => res.json(await orderService.cancel(req.user, req.params.id)));
  return router;
}
