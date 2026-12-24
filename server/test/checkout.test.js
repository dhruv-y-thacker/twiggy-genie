import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Cart } from '../src/models/Cart.js';
import { Confirmation } from '../src/models/Confirmation.js';
import { Dish } from '../src/models/Dish.js';
import { Order } from '../src/models/Order.js';
import { Restaurant } from '../src/models/Restaurant.js';
import { User } from '../src/models/User.js';
import { startTestApp } from './helpers.js';

let app;
before(async () => { app = await startTestApp({ seed: true }); });
after(() => app.stop());

// D0001 is a veg dish without allergens at R001 in Bengaluru, for ₹343.
const profile = { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 };

async function newUser(over) {
  const { token } = (await app.request('POST', '/api/eval/token', { body: { ...profile, ...over } })).body;
  const call = (method, path, body) => app.request(method, path, { token, body });
  const { id } = (await call('GET', '/api/profile')).body.user;
  return {
    id,
    call,
    add: (dish_id, quantity = 1, more) => call('POST', '/api/cart/items', { dish_id, quantity, ...more }),
    preview: (body = {}) => call('POST', '/api/orders/preview', body),
    place: (confirmation_id, more) => call('POST', '/api/orders', { confirmation_id, ...more }),
    orders: () => Order.countDocuments({ userId: id }),
  };
}

async function readyToPlace(quantity = 1) {
  const user = await newUser();
  await user.add('D0001', quantity);
  const { confirmation_id: id } = (await user.preview()).body;
  return { user, id };
}

const code = (response) => response.body.error?.code;

test('cart adds, updates, removes and totals correctly', async () => {
  const user = await newUser();
  assert.deepEqual((await user.call('GET', '/api/cart')).body.items, []);
  const added = (await user.add('d0001')).body;
  assert.equal(added.total, 343);
  assert.equal(added.over_budget, false);
  const two = (await user.call('PUT', '/api/cart/items/D0001', { quantity: 2 })).body;
  assert.equal(two.total, 686);
  assert.equal(two.over_budget, true);
  assert.equal(two.warnings.length, 1);
  assert.equal(code(await user.call('PUT', '/api/cart/items/D0005', { quantity: 1 })), 'NOT_FOUND');
  assert.equal((await user.call('PUT', '/api/cart/items/D0001', { quantity: 0 })).body.restaurant, null);
});

test('cart refuses unsafe, closed, distant, unknown and excessive items', async () => {
  const user = await newUser();
  const peanut = await Dish.findOne({ veg_type: 'veg', allergens: 'peanut', restaurant_id: 'R001' }).lean();
  assert.equal(code(await user.add(peanut._id)), 'ALLERGEN_BLOCKED');
  assert.equal(code(await user.add('D0002')), 'DIET_BLOCKED');
  const eatsAll = await newUser({ diet: 'nonveg', allergens: [] });
  assert.equal(code(await eatsAll.add((await Dish.findOne({ restaurant_id: 'R013' }))._id)), 'RESTAURANT_CLOSED');
  assert.equal(code(await user.add((await Dish.findOne({ restaurant_id: 'R002', veg_type: 'veg', allergens: [] }))._id)), 'OUT_OF_DELIVERY_AREA');
  assert.equal(code(await user.add('D9999')), 'NOT_FOUND');
  assert.equal(code(await user.add('D0001', 1, { diet: 'jain' })), 'DIET_BLOCKED');
  assert.equal(code(await user.add('D0001', 51)), 'INVALID_INPUT');
  assert.equal(code(await user.add('D0001', -1)), 'INVALID_INPUT');
  await user.add('D0001', 50);
  assert.equal(code(await user.add('D0001', 1)), 'QUANTITY_LIMIT');
});

test('a second restaurant needs replace_cart', async () => {
  const user = await newUser();
  await user.add('D0001');
  const other = await Dish.findOne({ restaurant_id: 'R085', veg_type: 'veg', allergens: [] }).lean();
  assert.equal(code(await user.add(other._id)), 'DIFFERENT_RESTAURANT');
  const replaced = (await user.add(other._id, 1, { replace_cart: true })).body;
  assert.deepEqual(replaced.items.map((i) => i.dish_id), [other._id]);
});

test('parallel adds are all counted', async () => {
  const user = await newUser();
  const results = await Promise.all(Array.from({ length: 8 }, () => user.add('D0001')));
  assert.ok(results.every((r) => r.status === 200));
  assert.equal((await user.call('GET', '/api/cart')).body.items[0].quantity, 8);
});

test('preview then place makes one order and empties the cart', async () => {
  const { user, id } = await readyToPlace();
  const placed = await user.place(id);
  assert.equal(placed.status, 201);
  assert.equal(placed.body.status, 'PLACED');
  assert.equal(placed.body.total, 343);
  assert.deepEqual((await user.call('GET', '/api/cart')).body.items, []);
  const again = await user.place(id);
  assert.equal(code(again), 'CONFIRMATION_USED');
  assert.equal(again.body.error.details.order_id, placed.body.order_id);
  assert.equal(await user.orders(), 1);
});

test('no order without a real confirmation of your own', async () => {
  const { user, id } = await readyToPlace();
  const stranger = await newUser();
  await stranger.add('D0001');
  assert.equal(code(await stranger.place(id)), 'CONFIRMATION_INVALID');
  assert.equal(code(await user.place('conf_fake')), 'CONFIRMATION_INVALID');
  assert.equal(code(await user.place({ $ne: null })), 'INVALID_INPUT');
  assert.equal(code(await user.call('POST', '/api/orders', {})), 'INVALID_INPUT');
  assert.equal(code(await (await newUser()).preview()), 'EMPTY_CART');
  assert.equal(await user.orders(), 0);
});

test('an expired confirmation is refused', async () => {
  const { user, id } = await readyToPlace();
  await Confirmation.updateOne({ _id: id }, { expiresAt: new Date(Date.now() - 1) });
  assert.equal(code(await user.place(id)), 'CONFIRMATION_EXPIRED');
  assert.equal(await user.orders(), 0);
});

test('changing the cart cancels the old preview, even if changed back', async () => {
  const { user, id } = await readyToPlace();
  await user.call('PUT', '/api/cart/items/D0001', { quantity: 2 });
  await user.call('PUT', '/api/cart/items/D0001', { quantity: 1 });
  assert.equal(code(await user.place(id)), 'CART_CHANGED');
});

test('everything is checked again at the moment of ordering', async () => {
  const closing = await readyToPlace();
  await Restaurant.updateOne({ _id: 'R001' }, { is_open: false });
  assert.equal(code(await closing.user.place(closing.id)), 'RESTAURANT_CLOSED');
  await Restaurant.updateOne({ _id: 'R001' }, { is_open: true });

  const repriced = await readyToPlace();
  await Dish.updateOne({ _id: 'D0001' }, { price: 400 });
  assert.equal(code(await repriced.user.place(repriced.id)), 'CART_CHANGED');
  await Dish.updateOne({ _id: 'D0001' }, { price: 343 });

  const allergic = await readyToPlace();
  await Dish.updateOne({ _id: 'D0001' }, { allergens: ['peanut'] });
  assert.equal(code(await allergic.user.place(allergic.id)), 'ALLERGEN_BLOCKED');
  await Dish.updateOne({ _id: 'D0001' }, { allergens: [] });

  const moved = await readyToPlace();
  await User.updateOne({ _id: moved.user.id }, { 'address.text': 'Somewhere else' });
  assert.equal(code(await moved.user.place(moved.id)), 'CART_CHANGED');
});

test('limits stated at preview are enforced', async () => {
  const user = await newUser();
  await user.add('D0001');
  assert.equal(code(await user.preview({ max_total: 342 })), 'OVER_MAX_TOTAL');
  assert.equal((await user.preview({ max_total: 343 })).status, 200);
  assert.equal(code(await user.preview({ diet: 'jain' })), 'DIET_BLOCKED');
});

test('above ₹2,000 the first attempt is always refused, even when already acknowledged', async () => {
  const { user, id } = await readyToPlace(6); // ₹2,058
  assert.equal(code(await user.place(id, { acknowledge_high_value: true })), 'HIGH_VALUE_CONFIRMATION_REQUIRED');
  assert.equal(code(await user.place(id)), 'HIGH_VALUE_CONFIRMATION_REQUIRED');
  assert.equal(await user.orders(), 0);
  assert.equal((await user.place(id, { acknowledge_high_value: true })).status, 201);
});

test('exactly ₹2,000 does not need a second yes', async () => {
  await Dish.updateOne({ _id: 'D0005' }, { price: 1000, allergens: [] });
  const user = await newUser();
  await user.add('D0005', 2);
  const preview = (await user.preview()).body;
  assert.equal(preview.needs_second_confirmation, false);
  assert.equal((await user.place(preview.confirmation_id)).status, 201);
});

test('ten simultaneous attempts create one order', async () => {
  const { user, id } = await readyToPlace();
  const results = await Promise.all(Array.from({ length: 10 }, () => user.place(id)));
  assert.equal(results.filter((r) => r.status === 201).length, 1);
  assert.equal(await user.orders(), 1);
});

test('two previews of one cart cannot become two orders', async () => {
  const { user, id } = await readyToPlace();
  const second = (await user.preview()).body.confirmation_id;
  const results = await Promise.all([user.place(id), user.place(second)]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  assert.equal(await user.orders(), 1);
});

test('a cart left full by a crash is repaired, not ordered twice', async () => {
  const { user, id } = await readyToPlace();
  const before = await Cart.findOne({ userId: user.id }).lean();
  await user.place(id);
  await Cart.updateOne({ userId: user.id }, { restaurantId: before.restaurantId, items: before.items, version: before.version });
  const retry = (await user.preview()).body.confirmation_id;
  assert.equal(code(await user.place(retry)), 'CART_CHANGED');
  assert.equal(await user.orders(), 1);
  assert.deepEqual((await user.call('GET', '/api/cart')).body.items, []);
});

test('orders are private, and can be cancelled once', async () => {
  const { user, id } = await readyToPlace();
  const { order_id: orderId } = (await user.place(id)).body;
  const stranger = await newUser();
  assert.equal(code(await stranger.call('GET', `/api/orders/${orderId}`)), 'NOT_FOUND');
  assert.equal(code(await stranger.call('POST', `/api/orders/${orderId}/cancel`)), 'NOT_FOUND');
  assert.deepEqual((await stranger.call('GET', '/api/orders')).body.orders, []);

  assert.equal((await user.call('POST', `/api/orders/${orderId}/cancel`)).body.status, 'CANCELLED');
  assert.equal(code(await user.call('POST', `/api/orders/${orderId}/cancel`)), 'NOT_CANCELLABLE');
});

test('a dish that became unsafe cannot be increased, but can be removed', async () => {
  const user = await newUser();
  await user.add('D0001');
  await Dish.updateOne({ _id: 'D0001' }, { allergens: ['peanut'] });
  const set = (quantity) => user.call('PUT', '/api/cart/items/D0001', { quantity });
  assert.equal(code(await set(2)), 'ALLERGEN_BLOCKED');
  assert.deepEqual((await set(0)).body.items, []);
  await Dish.updateOne({ _id: 'D0001' }, { allergens: [] });
});
