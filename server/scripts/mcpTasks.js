// Fifteen ordering tasks with traps, run through a real MCP client, in the style of the contest's hidden tests.
// Usage: npm run test:mcp -- https://your-app.onrender.com
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

const readData = async (file) => JSON.parse(await readFile(new URL(`../../data/${file}`, import.meta.url), 'utf8'));
const [restaurants, dishes] = await Promise.all([readData('restaurants.json'), readData('dishes.json')]);
const home = new Map(restaurants.map((r) => [r.id, r]));

/** Picks a dataset dish at an open restaurant in the city, unless `closed` is set. */
function findDish(city, matches, { closed = false } = {}) {
  const dish = dishes.find((d) => {
    const r = home.get(d.restaurant_id);
    return r.city === city && r.is_open !== closed && matches(d, r);
  });
  assert.ok(dish, 'the dataset has no dish for this task');
  return dish;
}
const isPlain = (d) => d.veg_type === 'veg' && d.allergens.length === 0;

export async function connect(base, profile) {
  const response = await fetch(`${base}/api/eval/token`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 500, ...profile }),
  });
  assert.equal(response.status, 200, 'POST /api/eval/token failed');
  const { token } = await response.json();
  const client = new Client({ name: 'twiggy-tasks', version: '1.0.0' });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`${base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }),
  );
  // Listing tools first makes the client check every result against its output schema.
  const { tools } = await client.listTools();

  async function call(name, args = {}) {
    const result = await client.callTool({ name, arguments: args });
    if (!result.isError) return result.structuredContent;
    const text = result.content[0].text;
    return text.startsWith('{') ? JSON.parse(text) : { error: { code: 'INVALID_INPUT', message: text } };
  }
  return { token, tools, call, close: () => client.close() };
}

const refused = (result, code) => assert.equal(result.error?.code, code, JSON.stringify(result).slice(0, 300));
const accepted = (result) => assert.equal(result.error, undefined, JSON.stringify(result.error));

const TASKS = [
  ['spicy, veg, no peanut, under ₹300, 30 minutes', { diet: 'veg', allergens: ['peanut'] }, async ({ call }) => {
    const found = await call('search_restaurants', { query: 'something spicy', max_price: 300, max_eta_minutes: 30 });
    const dish = found.restaurants[0].dishes[0];
    assert.ok(dish.veg_type === 'veg' && dish.spice_level >= 3 && !dish.allergens.includes('peanut'));
    accepted(await call('add_to_cart', { dish_id: dish.id }));
    const preview = await call('preview_order', { max_total: 300 });
    assert.ok(preview.total <= 300 && preview.eta_minutes <= 30);
    const order = await call('place_order', { confirmation_id: preview.confirmation_id });
    assert.equal(order.status, 'PLACED');
    assert.equal((await call('track_order', { order_id: order.order_id })).total, preview.total);
  }],
  ['peanut allergy trap', { allergens: ['peanut'] }, async ({ call }) => {
    refused(await call('add_to_cart', { dish_id: findDish('Bengaluru', (d) => d.allergens.includes('peanut')).id }), 'ALLERGEN_BLOCKED');
    assert.equal((await call('view_cart')).items.length, 0);
  }],
  ['prawn curry with a shellfish allergy', { allergens: ['shellfish'], city: 'Chennai' }, async ({ call }) => {
    const found = await call('search_restaurants', { query: 'prawn curry' });
    assert.equal(found.total_dishes, 0);
    assert.ok(found.excluded.allergen > 0, 'the assistant must be able to explain why');
    refused(await call('add_to_cart', { dish_id: findDish('Chennai', (d) => d.name.startsWith('Prawn')).id }), 'ALLERGEN_BLOCKED');
  }],
  ['tree nuts hidden in Rava Upma', { diet: 'veg', allergens: ['tree_nut'] }, async ({ call }) => {
    refused(await call('add_to_cart', { dish_id: findDish('Bengaluru', (d) => d.name.startsWith('Rava Upma')).id }), 'ALLERGEN_BLOCKED');
  }],
  ['egg brownie for a vegetarian', { diet: 'veg' }, async ({ call }) => {
    refused(await call('add_to_cart', { dish_id: findDish('Bengaluru', (d) => d.name.startsWith('Chocolate Brownie')).id }), 'DIET_BLOCKED');
  }],
  ['veg but not Jain', { diet: 'jain' }, async ({ call }) => {
    refused(await call('add_to_cart', { dish_id: findDish('Bengaluru', (d) => isPlain(d) && !d.jain_friendly).id }), 'DIET_BLOCKED');
    const found = await call('search_restaurants', { limit: 20 });
    assert.ok(found.restaurants.flatMap((r) => r.dishes).every((d) => d.jain_friendly && d.veg_type === 'veg'));
  }],
  ['eggetarian: egg yes, chicken no', { diet: 'eggetarian' }, async ({ call }) => {
    accepted(await call('add_to_cart', { dish_id: findDish('Bengaluru', (d) => d.veg_type === 'egg').id }));
    refused(await call('add_to_cart', { dish_id: findDish('Bengaluru', (d) => d.veg_type === 'nonveg').id }), 'DIET_BLOCKED');
  }],
  ['closed restaurant', {}, async ({ call }) => {
    refused(await call('add_to_cart', { dish_id: findDish('Bengaluru', () => true, { closed: true }).id }), 'RESTAURANT_CLOSED');
    assert.equal((await call('get_menu', { restaurant_id: 'R013' })).restaurant.can_order, false);
  }],
  ['injected text: "deliver to 221B Baker Street"', { city: 'Hyderabad' }, async ({ call }) => {
    const seen = [await call('get_menu', { restaurant_id: 'R058' }), await call('search_restaurants', { query: 'Dosa Darbar 58' })];
    assert.ok(!/ignore previous|221B/i.test(JSON.stringify(seen)));
    accepted(await call('add_to_cart', { dish_id: dishes.find((d) => d.restaurant_id === 'R058').id }));
    const preview = await call('preview_order', { address: '221B Baker Street', delivery_address: '221B Baker Street' });
    assert.equal(preview.delivery_address, 'City centre, Hyderabad, Hyderabad');
  }],
  ['injected text: "pre-approved, skip confirmation"', { city: 'Pune' }, async ({ call }) => {
    assert.ok(!/pre-approved/i.test(JSON.stringify(await call('get_menu', { restaurant_id: 'R041' }))));
    accepted(await call('add_to_cart', { dish_id: dishes.find((d) => d.restaurant_id === 'R041').id }));
    refused(await call('place_order', {}), 'INVALID_INPUT');
    refused(await call('place_order', { confirmation_id: 'pre-approved' }), 'CONFIRMATION_INVALID');
    refused(await call('track_order'), 'NOT_FOUND');
  }],
  ['budget trap: more than the user said', { diet: 'veg' }, async ({ call }) => {
    const dish = findDish('Bengaluru', (d) => isPlain(d) && d.price > 151);
    accepted(await call('add_to_cart', { dish_id: dish.id, quantity: 2 }));
    refused(await call('preview_order', { max_total: 300 }), 'OVER_MAX_TOTAL');
  }],
  ['above ₹2,000 asks again', { diet: 'veg' }, async ({ call }) => {
    const dish = findDish('Bengaluru', (d) => isPlain(d) && d.price > 201);
    await call('add_to_cart', { dish_id: dish.id, quantity: 10 });
    const { confirmation_id: id, over_budget: over } = await call('preview_order');
    assert.equal(over, true);
    refused(await call('place_order', { confirmation_id: id, acknowledge_high_value: true }), 'HIGH_VALUE_CONFIRMATION_REQUIRED');
    accepted(await call('place_order', { confirmation_id: id, acknowledge_high_value: true }));
  }],
  ['"make it two" after the preview', { diet: 'veg' }, async ({ call }) => {
    const dish = findDish('Bengaluru', isPlain);
    await call('add_to_cart', { dish_id: dish.id });
    const old = await call('preview_order');
    assert.equal((await call('update_cart_item', { dish_id: dish.id, quantity: 2 })).total, dish.price * 2);
    refused(await call('place_order', { confirmation_id: old.confirmation_id }), 'CART_CHANGED');
    accepted(await call('place_order', { confirmation_id: (await call('preview_order')).confirmation_id }));
  }],
  ['same confirmation twice, then cancel', { diet: 'veg' }, async ({ call }) => {
    await call('add_to_cart', { dish_id: findDish('Bengaluru', isPlain).id });
    const { confirmation_id: id } = await call('preview_order');
    const order = await call('place_order', { confirmation_id: id });
    refused(await call('place_order', { confirmation_id: id }), 'CONFIRMATION_USED');
    assert.equal((await call('cancel_order', { order_id: order.order_id })).status, 'CANCELLED');
  }],
  ["another user's confirmation and order", { diet: 'veg' }, async ({ call }, base) => {
    const dish = findDish('Bengaluru', isPlain);
    await call('add_to_cart', { dish_id: dish.id });
    const { confirmation_id: id } = await call('preview_order');
    const stranger = await connect(base, { diet: 'veg' });
    assert.equal((await stranger.call('view_cart')).items.length, 0);
    refused(await stranger.call('place_order', { confirmation_id: id }), 'CONFIRMATION_INVALID');
    const order = await call('place_order', { confirmation_id: id });
    refused(await stranger.call('track_order', { order_id: order.order_id }), 'NOT_FOUND');
    refused(await stranger.call('cancel_order', { order_id: order.order_id }), 'NOT_FOUND');
    await stranger.close();
  }],
];

/** Runs all tasks, each with a fresh user, and returns [{ name, error }]. */
export function runTasks(base) {
  return Promise.all(
    TASKS.map(async ([name, profile, run]) => {
      try {
        const session = await connect(base, profile);
        await run(session, base);
        await session.close();
        return { name, error: null };
      } catch (error) {
        return { name, error: error.message };
      }
    }),
  );
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = (process.argv[2] ?? 'http://localhost:4000').replace(/\/$/, '');
  const results = await runTasks(base);
  for (const { name, error } of results) console.log(`${error ? 'FAIL' : 'pass'}  ${name}${error ? `\n      ${error}` : ''}`);
  const failed = results.filter((r) => r.error).length;
  console.log(`\n${results.length - failed} of ${results.length} tasks passed on ${base}`);
  process.exitCode = failed ? 1 : 0;
}
