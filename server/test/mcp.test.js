import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { connect, runTasks } from '../scripts/mcpTasks.js';
import { startTestApp } from './helpers.js';

let app;
before(async () => { app = await startTestApp({ seed: true }); });
after(() => app.stop());

const REQUIRED = [
  'search_restaurants', 'get_menu', 'add_to_cart', 'view_cart',
  'preview_order', 'place_order', 'track_order', 'cancel_order',
];

test('all required tools exist, with input and output schemas', async () => {
  const { tools, close } = await connect(app.base, {});
  const names = tools.map((t) => t.name);
  for (const name of REQUIRED) assert.ok(names.includes(name), name);
  for (const tool of tools) {
    assert.equal(tool.inputSchema.type, 'object', tool.name);
    assert.ok(Object.keys(tool.outputSchema.properties).length > 0, tool.name);
    assert.ok(tool.description.length > 20);
  }
  const place = tools.find((t) => t.name === 'place_order');
  assert.deepEqual(place.inputSchema.required, ['confirmation_id']);
  const search = tools.find((t) => t.name === 'search_restaurants');
  assert.equal(search.inputSchema.properties.exclude_allergens.type, 'array');
  await close();
});

test('only a valid bearer token opens the endpoint', async () => {
  const post = (headers) =>
    fetch(`${app.base}/mcp`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...headers },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
    });
  const { token, close } = await connect(app.base, {});
  await close();
  const missing = await post({});
  assert.equal(missing.status, 401);
  assert.equal(missing.headers.get('www-authenticate'), 'Bearer');
  assert.equal((await post({ authorization: 'Bearer twg_wrong' })).status, 401);
  assert.equal((await post({ cookie: `twiggy_session=${token}` })).status, 401);
  assert.equal((await post({ authorization: `Bearer ${token}` })).status, 200);
  const get = await fetch(`${app.base}/mcp`, { headers: { authorization: `Bearer ${token}` } });
  assert.equal(get.status, 405);
});

test('one busy user is slowed down without blocking others on the same address', async () => {
  const [busy, calm] = await Promise.all([connect(app.base, {}), connect(app.base, {})]);
  const list = ({ token }) =>
    fetch(`${app.base}/mcp`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        accept: 'application/json, text/event-stream',
        authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
    }).then((res) => res.status);
  let status = 200;
  for (let sent = 0; sent < 320 && status === 200; sent += 20) {
    status = Math.max(...(await Promise.all(Array.from({ length: 20 }, () => list(busy)))));
  }
  assert.equal(status, 429);
  assert.equal(await list(calm), 200);
  await Promise.all([busy.close(), calm.close()]);
});

test('bad arguments come back as tool errors, not crashes', async () => {
  const { call, close } = await connect(app.base, {});
  assert.ok((await call('add_to_cart', { dish_id: 'D0001', quantity: 'many' })).error);
  assert.ok((await call('search_restaurants', { exclude_allergens: ['sesame'] })).error);
  assert.equal((await call('get_menu', { restaurant_id: 'R999' })).error.code, 'NOT_FOUND');
  await close();
});

test('a website user can create a token for an assistant and revoke it', async () => {
  const { cookie } = await app.request('POST', '/api/auth/signup', {
    body: { email: 'mcp@example.com', password: 'correct-horse', name: 'Ravi', diet: 'veg', address: { text: '1 MG Road', city: 'Pune' } },
  });
  const { token } = (await app.request('POST', '/api/tokens', { cookie })).body;
  assert.equal((await app.request('GET', '/api/cart', { token })).status, 200);
  assert.equal((await app.request('POST', '/api/tokens', { token })).status, 403, 'a token must not create more tokens');
  assert.equal((await app.request('DELETE', '/api/tokens', { cookie })).status, 204);
  assert.equal((await app.request('GET', '/api/cart', { token })).status, 401);
  assert.equal((await app.request('GET', '/api/cart', { cookie })).status, 200);
});

test('fifteen ordering tasks with traps', async () => {
  const failed = (await runTasks(app.base)).filter((r) => r.error);
  assert.deepEqual(failed, []);
});
