import assert from 'node:assert/strict';
import { test } from 'node:test';
import { withCityCache } from '../src/repositories/catalogueRepository.js';

function setup(findCity) {
  const calls = [];
  const clock = { time: 0 };
  const source = { findCity: async (city) => { calls.push(city); return findCity(city); } };
  return { calls, clock, cached: withCityCache(source, { ttlMs: 100, now: () => clock.time }) };
}

test('simultaneous requests share one database read, and each city is separate', async () => {
  const { calls, cached } = setup((city) => ({ city }));
  const results = await Promise.all([cached.findCity('Pune'), cached.findCity('Pune'), cached.findCity('Delhi')]);
  assert.deepEqual(results.map((r) => r.city), ['Pune', 'Pune', 'Delhi']);
  assert.deepEqual(calls, ['Pune', 'Delhi']);
});

test('data is read again after it expires', async () => {
  const { calls, clock, cached } = setup(() => ({}));
  await cached.findCity('Pune');
  clock.time = 99;
  await cached.findCity('Pune');
  assert.equal(calls.length, 1);
  clock.time = 100;
  await cached.findCity('Pune');
  assert.equal(calls.length, 2);
});

test('a failed read is not remembered', async () => {
  let fail = true;
  const { cached } = setup(() => {
    if (fail) throw new Error('database down');
    return { ok: true };
  });
  await assert.rejects(cached.findCity('Pune'), /database down/);
  fail = false;
  assert.deepEqual(await cached.findCity('Pune'), { ok: true });
});
