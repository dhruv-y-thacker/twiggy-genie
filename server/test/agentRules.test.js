import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setFlagsFromString } from 'node:v8';
import { runInNewContext } from 'node:vm';
import { checkCall, learnLimits, recordResult, setLimits } from '../src/agent/gates.js';
import { createLlm } from '../src/agent/llm.js';
import { mergeLimits, readStatedLimits } from '../src/domain/statedLimits.js';
import { claimsOrder } from '../src/domain/claims.js';
import { isClearYes } from '../src/domain/yes.js';
import { trimHistory } from '../src/services/chatService.js';
import { deadline } from '../src/deadline.js';
import { startFakeLlm } from './fakeLlm.js';

test('a clear yes, and everything that only looks like one', () => {
  const yes = ['yes', 'Yes!', 'yes please', 'ok, go ahead', 'Yes, place the order', 'haan', 'haan bhai kar do', 'confirm', 'theek hai', 'do it', 'हाँ', 'yes, order it now'];
  const no = ['yes but make it two', 'yes?', 'no', 'not yes', 'yes and add a coke', 'ok what about dessert', 'yes 2', 'nahi', 'do not place it', 'ruko', '', 'good', 'yesterday', 'haan par ek aur'];
  for (const text of yes) assert.equal(isClearYes(text), true, text);
  for (const text of no) assert.equal(isClearYes(text), false, text);
});

test('limits are read from the words of the user', () => {
  const cases = [
    ['order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian', { allergens: ['peanut'], diet: 'veg', maxTotal: 300 }],
    ['a vegetarian dinner without dairy under 350', { allergens: ['dairy'], diet: 'veg', maxTotal: 350 }],
    ['jain food, gluten free', { allergens: ['gluten'], diet: 'jain' }],
    ['chinese food, I am allergic to soy', { allergens: ['soy'] }],
    ["I'm allergic to prawns, milk and tree nuts", { allergens: ['shellfish', 'dairy', 'tree_nut'] }],
    ['no egg or peanut please, max ₹1,200', { allergens: ['egg', 'peanut'], maxTotal: 1200 }],
    ['nut allergy', { allergens: ['peanut', 'tree_nut'] }],
    ['300 ke andar kuch teekha', { maxTotal: 300 }],
    ['deliver within 30 minutes', {}],
    ['under 45 min', {}],
    ['no, peanuts are fine', {}],
    ['I am not vegetarian', {}],
    ['non-veg only', {}],
    ['non vegetarian thali', {}],
    ['chicken biryani for two', {}],
    ['make it two', {}],
  ];
  for (const [text, expected] of cases) {
    const { allergens, diet, maxTotal } = readStatedLimits(text);
    assert.deepEqual({ allergens: allergens.sort(), diet, maxTotal }, { diet: undefined, maxTotal: undefined, ...expected, allergens: [...(expected.allergens ?? [])].sort() }, text);
  }
  assert.deepEqual(readStatedLimits('I have a sesame allergy').unchecked, ['sesame']);
  assert.deepEqual(readStatedLimits('no onion please').unchecked, []);
});

test('chat limits only tighten, except the price, which follows the latest words', () => {
  const start = { diet: 'veg', allergens: ['peanut'], maxTotal: 300 };
  assert.deepEqual(mergeLimits(start, { diet: 'nonveg', allergens: [] }), start);
  assert.deepEqual(mergeLimits(start, { diet: 'jain', allergens: ['egg'], maxTotal: 500 }), { diet: 'jain', allergens: ['peanut', 'egg'], maxTotal: 500 });
  assert.equal(mergeLimits(start, readStatedLimits('forget the budget')).maxTotal, null);
});

test('an allergen only the LLM understood is remembered for later calls', () => {
  const state = { turn: 1, pending: null, limits: { diet: null, allergens: [], maxTotal: null } };
  learnLimits(state, { exclude_allergens: ['prawns', 'moon dust', 7] }); // "prawns make me sick"
  assert.deepEqual(checkCall(state, 'add_to_cart', { dish_id: 'D1' }, { saidYes: false }).args, { dish_id: 'D1', exclude_allergens: ['shellfish'] });
});

const stateAt = (turn, pending = null) => ({ turn, pending, limits: { diet: 'veg', allergens: ['peanut'], maxTotal: 300 } });

test('gates add the limits even when the LLM leaves them out or tries to loosen them', () => {
  const run = (name, args) => checkCall(stateAt(1), name, args, { saidYes: false }).args;
  assert.deepEqual(run('search_restaurants', { diet: 'nonveg', max_price: 900 }), { diet: 'veg', max_price: 300, exclude_allergens: ['peanut'] });
  assert.deepEqual(run('preview_order', { max_total: 200, diet: 'jain' }), { diet: 'jain', max_total: 200, exclude_allergens: ['peanut'] });
  assert.deepEqual(run('add_to_cart', { dish_id: 'D1' }), { dish_id: 'D1', diet: 'veg', exclude_allergens: ['peanut'] });
  assert.deepEqual(run('get_menu', { restaurant_id: 'R1' }), { restaurant_id: 'R1' });
});

test('place_order needs a preview from an earlier turn and a yes; a high amount needs a second one', () => {
  const place = (state, saidYes) => checkCall(state, 'place_order', { confirmation_id: 'made-up', acknowledge_high_value: true }, { saidYes });
  assert.equal(place(stateAt(2), true).refusal.code, 'PREVIEW_REQUIRED');
  const state = stateAt(1);
  recordResult(state, 'preview_order', { result: { confirmation_id: 'conf_1', total: 2500 } });
  assert.equal(place(state, true).refusal.code, 'WAIT_FOR_YES', 'same turn as the preview');
  state.turn = 2;
  assert.equal(place(state, false).refusal.code, 'WAIT_FOR_YES');
  assert.deepEqual(place(state, true).args, { confirmation_id: 'conf_1', acknowledge_high_value: false });
  recordResult(state, 'place_order', { error: { code: 'HIGH_VALUE_CONFIRMATION_REQUIRED' } });
  assert.equal(place(state, true).refusal.code, 'WAIT_FOR_YES', 'the same yes cannot count twice');
  state.turn = 3;
  assert.deepEqual(place(state, true).args, { confirmation_id: 'conf_1', acknowledge_high_value: true });
  recordResult(state, 'update_cart_item', { result: {} });
  assert.equal(place(state, true).refusal.code, 'PREVIEW_REQUIRED', 'a cart change cancels the preview');
});

test('old tool results are shortened and old turns dropped, never splitting a call from its result', () => {
  const turn = (i) => [
    { role: 'user', content: `q${i}` },
    { role: 'assistant', content: null, tool_calls: [{ id: `c${i}` }] },
    { role: 'tool', tool_call_id: `c${i}`, content: 'long result' },
    { role: 'assistant', content: 'a' },
  ];
  const trimmed = trimHistory(Array.from({ length: 20 }, (_, i) => turn(i)).flat());
  assert.equal(trimmed.length, 12 * 4);
  assert.equal(trimmed[0].content, 'q8');
  assert.equal(trimmed.filter((m) => m.content === 'long result').length, 2);
  assert.deepEqual(trimHistory([]), []);
});

/** Time that moves only when the client sleeps. */
function fakeClock() {
  let time = 0;
  return { now: () => time, sleep: async (ms) => { time += ms; } };
}

test('LLM client: retries, falls back, keeps signatures, stops on a bad key', async (t) => {
  const fake = await startFakeLlm();
  t.after(fake.stop);
  const errors = t.mock.method(console, 'error', () => {});
  const llm = createLlm({ apiKey: 'k', baseUrl: fake.url, models: ['main', 'spare'], ...fakeClock() });
  const ask = () => llm.chat({ messages: [{ role: 'user', content: 'hi' }] });

  fake.play({ status: 429 }, { status: 503 }, 'hello there');
  const reply = await ask();
  assert.deepEqual(fake.requests.map((r) => r.model), ['main', 'spare', 'main'], 'the other model is tried before waiting');
  assert.equal(reply.message.content, 'hello there');
  assert.deepEqual(reply.usage, { input: 100, output: 15 }, 'thinking tokens are counted');

  fake.play({ status: 503 }, 'from the spare');
  assert.equal((await ask()).model, 'spare');

  const slow = createLlm({ apiKey: 'k', baseUrl: fake.url, models: ['main'], timeoutMs: 100, sleep: async () => {} });
  fake.play({ hang: true }, 'second try');
  assert.equal((await slow.chat({ messages: [] })).message.content, 'second try');

  fake.play([{ tool: 'a', args: { x: 1 } }, { tool: 'b', args: { y: 'two' } }]);
  const { tool_calls: calls } = (await ask()).message;
  assert.deepEqual(calls.map((c) => [c.function.name, JSON.parse(c.function.arguments), c.extra_content.google.thought_signature]), [['a', { x: 1 }, 'sig-0'], ['b', { y: 'two' }, 'sig-1']]);

  fake.play({ status: 401 }, { status: 401 });
  await assert.rejects(ask, { code: 'LLM_FAILED' });
  assert.equal(fake.requests.length, 2, 'a bad key is not retried');
  assert.ok(errors.mock.callCount() > 0);
});

test('a time limit still fires after garbage collection', async () => {
  setFlagsFromString('--expose_gc');
  const collect = runInNewContext('gc');
  const { signal } = deadline(60, new AbortController().signal);
  for (let i = 0; i < 12; i += 1) {
    collect();
    await new Promise((resolve) => setTimeout(resolve, 15));
  }
  assert.equal(signal.aborted, true);
  const parent = new AbortController();
  const child = deadline(10_000, parent.signal);
  parent.abort();
  assert.equal(child.signal.aborted, true);
  child.clear();
});

test('the usual budget is not a price limit, but a limit the user said is', () => {
  const state = { turn: 1, pending: null, limits: { diet: null, allergens: [], maxTotal: null } };
  const run = (args) => checkCall(state, 'search_restaurants', args, { saidYes: false, budget: 500 }).args;
  assert.deepEqual(run({ max_price: 500 }), {});
  assert.deepEqual(run({ max_price: 200 }), { max_price: 200 });
  state.limits.maxTotal = 500;
  assert.deepEqual(run({}), { max_price: 500 });
});

test('a rate-limited model is left alone until its time is up, and the user is told how long', async (t) => {
  const fake = await startFakeLlm();
  t.after(fake.stop);
  t.mock.method(console, 'error', () => {});
  const limit = (quotaId, retryDelay) => ({ status: 429, body: [{ error: { details: [{ quotaId, retryDelay }] } }] });
  const clock = fakeClock();
  const waits = [];
  const llm = createLlm({ apiKey: 'k', baseUrl: fake.url, models: ['main', 'spare'], ...clock });
  const ask = () => llm.chat({ messages: [], onWait: (ms) => waits.push(ms) });

  fake.play(limit('PerMinute', '12s'), limit('PerMinute', '20s'), 'ok');
  assert.equal((await ask()).model, 'main');
  assert.deepEqual(waits, [12_000], 'waits as long as the provider asks, for the first model to be free');

  // Too long to keep someone waiting: say when to come back, and do not even ask the provider meanwhile.
  await clock.sleep(20_000);
  fake.play(limit('PerMinute', '50s'), limit('PerMinute', '55s'));
  await assert.rejects(ask, (error) => error.code === 'LLM_BUSY' && error.details.retry_after_seconds === 50);
  await assert.rejects(ask, { code: 'LLM_BUSY' });
  assert.equal(fake.requests.length, 2);

  await clock.sleep(60_000);
  fake.play(limit('GenerateRequestsPerDayPerProject', '5s'), limit('GenerateRequestsPerDayPerProject', '5s'));
  await assert.rejects(ask, { code: 'LLM_QUOTA' });
});

test('a new limit after the preview cancels the preview', () => {
  for (const words of ["wait, I'm allergic to soy", 'keep it under 100', 'I am jain']) {
    const state = { turn: 2, pending: { confirmationId: 'c', turn: 1, highValueTurn: null }, limits: { diet: null, allergens: [], maxTotal: null } };
    setLimits(state, readStatedLimits(words));
    assert.equal(state.pending, null, words);
  }
  const state = { turn: 2, pending: { turn: 1 }, limits: { diet: null, allergens: [], maxTotal: null } };
  setLimits(state, readStatedLimits('yes'));
  assert.ok(state.pending);
});

test('false claims of an order are recognised', () => {
  const claims = ['Your order has been placed!', 'I have placed your order.', 'Order is confirmed.', 'Aapka order place ho gaya hai!', 'Chilli Paneer order kiya hai.'];
  const fine = ['Shall I place the order?', 'Has your order been placed?', 'I can place it after you say yes.', 'Your order will be placed once you confirm.', 'Order place kar doon?', 'Your order has not been placed yet.'];
  for (const text of claims) assert.equal(claimsOrder(text), true, text);
  for (const text of fine) assert.equal(claimsOrder(text), false, text);
});
