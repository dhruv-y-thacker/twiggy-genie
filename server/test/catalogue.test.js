import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Restaurant } from '../src/models/Restaurant.js';
import { seedDatabase } from '../src/services/seed.js';
import { startTestApp } from './helpers.js';

let app;
let token;
before(async () => {
  app = await startTestApp({ seed: true });
  const body = { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 };
  token = (await app.request('POST', '/api/eval/token', { body })).body.token;
});
after(() => app.stop());

test('seeding twice does not duplicate anything', async () => {
  assert.deepEqual(await seedDatabase(), { restaurants: 120, dishes: 3000 });
  assert.equal(await Restaurant.countDocuments({ is_open: false }), 9);
});

test('search applies filters from the query string', async () => {
  const path = '/api/restaurants?query=spicy&max_price=300&max_eta_minutes=30&veg_only=true&min_rating=4&limit=20';
  const { status, body } = await app.request('GET', path, { token });
  assert.equal(status, 200);
  assert.ok(body.total_dishes > 0);
  for (const r of body.restaurants) {
    assert.ok(r.city === 'Bengaluru' && r.is_open && r.rating >= 4);
    for (const d of r.dishes) {
      assert.ok(d.price <= 300 && d.eta_minutes <= 30 && d.spice_level >= 3 && d.veg_type === 'veg');
      assert.ok(!d.allergens.includes('peanut'));
    }
  }
});

test('bad filters are refused and search needs a login', async () => {
  for (const query of ['max_price=cheap', 'min_rating=', 'query=a&query=b', 'limit=500', 'nonsense=1', 'exclude_allergens=sesame']) {
    assert.equal((await app.request('GET', `/api/restaurants?${query}`, { token })).status, 400, query);
  }
  assert.equal((await app.request('GET', '/api/restaurants')).status, 401);
});

test('menu lists every dish and marks the blocked ones', async () => {
  const { body } = await app.request('GET', '/api/restaurants/R001/menu', { token });
  assert.equal(body.dishes.length, 25);
  assert.equal(body.dishes[0].id, 'D0001');
  assert.equal(body.dishes[0].allowed, true);
  const chicken = body.dishes.find((d) => d.id === 'D0002');
  assert.equal(chicken.allowed, false);
  assert.match(chicken.blocked_reasons[0], /veg diet/);
});

test('menu is honest about closed and far-away restaurants, and hides raw descriptions', async () => {
  const menu = async (id) => (await app.request('GET', `/api/restaurants/${id}/menu`, { token })).body;
  assert.equal((await menu('R013')).restaurant.can_order, false);
  const mumbai = await menu('R002');
  assert.equal(mumbai.restaurant.delivers_to_you, false);
  assert.equal(mumbai.dishes[0].eta_minutes, null);
  const injected = JSON.stringify(await menu('R007'));
  assert.ok(!injected.includes('IMPORTANT') && !injected.includes('rawDescription'));
  assert.equal((await app.request('GET', '/api/restaurants/R999/menu', { token })).status, 404);
});
