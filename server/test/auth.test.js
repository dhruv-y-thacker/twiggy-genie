import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Token } from '../src/models/Token.js';
import { User } from '../src/models/User.js';
import { startTestApp } from './helpers.js';

let app;
before(async () => { app = await startTestApp(); });
after(() => app.stop());

const person = (email) => ({
  email,
  password: 'correct-horse',
  name: 'Asha',
  diet: 'veg',
  allergens: ['Peanuts'],
  budget: 400,
  address: { text: '12 MG Road', city: 'Bengaluru' },
});
const signup = (body) => app.request('POST', '/api/auth/signup', { body });

test('health check responds', async () => {
  assert.equal((await app.request('GET', '/health')).status, 200);
});

test('sign up, log out, log in', async () => {
  const created = await signup(person('Asha@Example.com'));
  assert.equal(created.status, 201);
  assert.equal(created.body.user.email, 'asha@example.com');
  assert.deepEqual(created.body.user.allergens, ['peanut']);
  assert.ok(!JSON.stringify(created.body).includes('assword'));
  assert.match(created.setCookie, /HttpOnly/);
  assert.match(created.setCookie, /SameSite=Lax/);

  const { cookie } = created;
  assert.equal((await app.request('GET', '/api/profile', { cookie })).status, 200);
  assert.equal((await app.request('POST', '/api/auth/logout', { cookie })).status, 204);
  assert.equal((await app.request('GET', '/api/profile', { cookie })).status, 401, 'the old cookie must stop working');

  const login = (password) =>
    app.request('POST', '/api/auth/login', { body: { email: 'asha@example.com', password } });
  assert.equal((await login('wrong-password')).status, 401);
  assert.equal((await login('correct-horse')).status, 200);
});

test('duplicate email is refused, even when both arrive together', async () => {
  const results = await Promise.all([signup(person('twin@example.com')), signup(person('twin@example.com'))]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
});

test('invalid sign-ups are refused', async () => {
  const bad = [
    { password: 'short' },
    { email: 'nope' },
    { diet: 'keto' },
    { allergens: ['sesame'] },
    { address: { text: 'Beach road', city: 'Goa' } },
    { address: { text: 'Far away', city: 'Pune', lat: 12.9, lng: 77.5 } },
    { address: { text: 'Half a location', city: 'Pune', lat: 18.5 } },
  ];
  for (const change of bad) {
    const result = await signup({ ...person('bad@example.com'), ...change });
    assert.equal(result.status, 400, JSON.stringify(change));
  }
  assert.equal(await User.countDocuments({ email: 'bad@example.com' }), 0);
});

test('login rejects a database operator in place of an email', async () => {
  const result = await app.request('POST', '/api/auth/login', { body: { email: { $ne: null }, password: 'x' } });
  assert.equal(result.status, 400);
});

test('broken JSON and unknown endpoints give clean errors', async () => {
  assert.equal((await app.request('POST', '/api/auth/login', { body: '{oops' })).body.error.code, 'INVALID_INPUT');
  assert.equal((await app.request('GET', '/api/nothing')).body.error.code, 'NOT_FOUND');
  const { token } = (await app.request('POST', '/api/eval/token', { body: { diet: 'veg', allergens: [], city: 'Pune' } })).body;
  assert.equal((await app.request('GET', '/api/restaurants/%E0%A4%A/menu', { token })).status, 400);
});

test('profile updates affect only their owner', async () => {
  const a = await signup(person('a@example.com'));
  const b = await signup(person('b@example.com'));
  const updated = await app.request('PATCH', '/api/profile', { cookie: a.cookie, body: { diet: 'jain', allergens: [] } });
  assert.equal(updated.body.user.diet, 'jain');
  assert.equal(updated.body.user.budget, 400);
  const other = await app.request('GET', '/api/profile', { cookie: b.cookie });
  assert.equal(other.body.user.diet, 'veg');
  const sneaky = await app.request('PATCH', '/api/profile', { cookie: a.cookie, body: { isEval: true } });
  assert.equal(sneaky.status, 400);
});

test('eval token makes a new user each time, with the requested profile', async () => {
  const body = { diet: 'eggetarian', allergens: ['peanut'], city: 'Mumbai', budget: 500 };
  const [one, two] = await Promise.all([1, 2].map(() => app.request('POST', '/api/eval/token', { body })));
  assert.equal(one.status, 200);
  assert.deepEqual(Object.keys(one.body), ['token']);

  const [first, second] = await Promise.all(
    [one, two].map((r) => app.request('GET', '/api/profile', { token: r.body.token })),
  );
  assert.notEqual(first.body.user.id, second.body.user.id);
  const { diet, allergens, budget, address } = first.body.user;
  assert.deepEqual({ diet, allergens, budget, city: address.city }, body);

  const edit = await app.request('PATCH', '/api/profile', { token: one.body.token, body: { allergens: [] } });
  assert.equal(edit.status, 403, 'an assistant must not be able to remove an allergy');
});

test('expired, fake and wrong-kind tokens are refused; only hashes are stored', async () => {
  const body = { diet: 'veg', allergens: [], city: 'Pune' };
  const { token } = (await app.request('POST', '/api/eval/token', { body })).body;
  assert.equal(await Token.countDocuments({ tokenHash: token }), 0);
  assert.equal((await app.request('GET', '/api/profile', { cookie: `twiggy_session=${token}` })).status, 401);
  assert.equal((await app.request('GET', '/api/profile', { token: 'twg_fake' })).status, 401);
  assert.equal((await app.request('GET', '/api/profile')).status, 401);

  const latest = await Token.findOne({ kind: 'mcp' }).sort({ _id: -1 });
  latest.expiresAt = new Date(Date.now() - 1000);
  await latest.save();
  assert.equal((await app.request('GET', '/api/profile', { token })).status, 401);
});
