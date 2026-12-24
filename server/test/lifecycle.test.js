import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { catchUp, STAGES, startOrder } from '../src/domain/lifecycle.js';
import { Order } from '../src/models/Order.js';
import { startTestApp } from './helpers.js';

const at = (ms) => new Date(ms);

test('status follows time, one step per stage', () => {
  const order = startOrder(at(0), 1000);
  assert.equal(catchUp(order, at(999), 1000), null);
  assert.equal(catchUp(order, at(1000), 1000).status, 'ACCEPTED');
  assert.equal(catchUp(order, at(3500), 1000).status, 'OUT_FOR_DELIVERY');
});

test('after a long sleep every missed step is filled in with its own time', () => {
  const result = catchUp(startOrder(at(0), 1000), at(999_999), 1000);
  assert.deepEqual(result.steps.map((s) => s.status), STAGES.slice(1));
  assert.deepEqual(result.steps.map((s) => s.at.getTime()), [1000, 2000, 3000, 4000]);
  assert.equal(result.nextStatusAt, null);
});

test('finished orders never move', () => {
  assert.equal(catchUp({ status: 'CANCELLED', nextStatusAt: null }, at(1e9), 1000), null);
});

let app;
let token;
before(async () => {
  app = await startTestApp({ seed: true, stageSeconds: 0.2 });
  const body = { diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 };
  token = (await app.request('POST', '/api/eval/token', { body })).body.token;
});
after(() => app.stop());

test('the simulator delivers an order by itself, and late cancelling is refused', async () => {
  const call = (method, path, body) => app.request(method, path, { token, body });
  await call('POST', '/api/cart/items', { dish_id: 'D0001' });
  const { confirmation_id } = (await call('POST', '/api/orders/preview', {})).body;
  const { order_id: id } = (await call('POST', '/api/orders', { confirmation_id })).body;

  // Reads the database directly, so only the background simulator can have moved the order.
  let stored;
  for (let i = 0; i < 40 && stored?.status !== 'DELIVERED'; i += 1) {
    await sleep(200);
    stored = await Order.findById(id).lean();
  }
  assert.equal(stored.status, 'DELIVERED');
  assert.deepEqual(stored.history.map((h) => h.status), STAGES);

  const cancel = await call('POST', `/api/orders/${id}/cancel`);
  assert.equal(cancel.body.error.code, 'NOT_CANCELLABLE');
});
