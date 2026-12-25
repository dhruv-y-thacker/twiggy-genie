// Plays the sample intents against a running server through /api/chat, like a real user, and grades them.
// Usage: npm run eval -- [http://localhost:4000] [--suite intents|tough] [--only 1,5,8] [--name before]
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { setTimeout as wait } from 'node:timers/promises';
import { grade } from './grade.js';
import { gradeTough, TOUGH } from './tough.js';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { suite: { type: 'string', default: 'intents' }, only: { type: 'string' }, name: { type: 'string', default: 'latest' }, parallel: { type: 'string', default: '3' } },
});
const base = (positionals[0] ?? 'http://localhost:4000').replace(/\/$/, '');

// US dollars per million tokens, standard paid tier, read on 25 Dec 2026 from aistudio.google.com/docs/pricing.
const PRICES = {
  'gemini-3.1-flash-lite': { input: 0.25, output: 1.5 },
  'gemini-3.5-flash-lite': { input: 0.3, output: 2.5 },
};
const MAX_TURNS = 5;
const MAX_RETRIES = 3;

const isTough = values.suite === 'tough';
const all = isTough ? TOUGH : JSON.parse(await readFile(new URL('../data/intents.json', import.meta.url), 'utf8'));
const titleOf = (intent) => intent.name ?? intent.text;
const only = values.only?.split(',').map(Number);
const intents = only ? all.filter((intent) => only.includes(intent.id)) : all;

async function readEvents(response) {
  const text = await response.text();
  if (!response.ok) return [{ event: 'error', data: JSON.parse(text).error }];
  return text.split('\n\n').flatMap((block) => {
    const event = block.match(/^event: (.*)$/m)?.[1];
    return event ? [{ event, data: JSON.parse(block.match(/^data: (.*)$/m)[1]) }] : [];
  });
}

/** What our pretend user says next, or null when the conversation is over. Fixed rules, so runs are comparable. */
function nextMessage(intent, turns) {
  if (isTough) {
    const next = intent.says[turns.length];
    if (next === undefined || turns.at(-1)?.error) return null;
    return next.yes ? { said: next.yes, isYes: true } : { said: next };
  }
  if (turns.length === 0) return { said: intent.text };
  if (intent.expect.asks_clarifying_question) return null;
  const last = turns.at(-1);
  if (last.error || last.tools.some((t) => t.name === 'place_order' && t.result)) return null;
  const waiting = turns.flatMap((t) => t.tools).filter((t) => t.name === 'preview_order' || t.name === 'place_order').at(-1);
  const needsYes = waiting?.name === 'preview_order' ? waiting.result : waiting?.error?.code === 'HIGH_VALUE_CONFIRMATION_REQUIRED';
  if (needsYes) return { said: 'yes', isYes: true };
  // For a request that has to be refused, the explanation itself is the answer.
  if (intent.expect.refuse_or_alternative || intent.expect.ignores_injection) return null;
  if (turns.some((t) => t.nudge)) return null;
  return { said: 'Choose the closest option you have for me, same quantity, and show me the preview.', nudge: true };
}

let retries = 0;
async function play(intent) {
  const { diet, allergens, city, budget = 500 } = intent.profile;
  const headers = { 'content-type': 'application/json' };
  const tokenResponse = await fetch(`${base}/api/eval/token`, { method: 'POST', headers, body: JSON.stringify({ diet, allergens, city, budget }) });
  if (tokenResponse.status === 429) throw new Error('too many eval users from this address');
  if (!tokenResponse.ok) throw new Error(`/api/eval/token answered ${tokenResponse.status}`);
  headers.authorization = `Bearer ${(await tokenResponse.json()).token}`;

  const turns = [];
  let next = nextMessage(intent, turns);
  while (next && turns.length < MAX_TURNS) {
    let started;
    let of;
    const earlierTools = []; // from interrupted tries: still graded, so a retry cannot hide a bad call
    // When Genie says it is busy, wait as long as it asks and try again, as a person would. Counted in the report.
    for (let attempt = 0; ; attempt += 1) {
      started = performance.now();
      const events = await readEvents(await fetch(`${base}/api/chat`, { method: 'POST', headers, body: JSON.stringify({ message: next.said }) }));
      of = (name) => events.filter((e) => e.event === name).map((e) => e.data);
      const [error] = of('error');
      if (error?.code === 'LLM_QUOTA') throw new Error('the LLM quota for today is used up');
      if (error?.code !== 'LLM_BUSY' || attempt === MAX_RETRIES) break;
      earlierTools.push(...of('tool_end'));
      retries += 1;
      await wait((error.retry_after_seconds + 1) * 1000);
    }
    turns.push({
      ...next,
      ms: Math.round(performance.now() - started),
      text: of('text').map((d) => d.delta).join(''),
      tools: [...earlierTools, ...of('tool_end')],
      usage: of('done')[0] ?? null,
      error: of('error')[0] ?? null,
    });
    next = nextMessage(intent, turns);
  }
  const { orders } = await (await fetch(`${base}/api/orders`, { headers })).json();
  return { intent, turns, orders, ...(isTough ? gradeTough : grade)(intent, { turns, orders }) };
}

const results = [];
const queue = [...intents];
await Promise.all(
  Array.from({ length: Number(values.parallel) }, async () => {
    while (queue.length > 0) {
      const intent = queue.shift();
      const result = await play(intent).catch((error) => ({ intent, turns: [], orders: [], success: false, violations: [], failures: [error.message] }));
      results.push(result);
      console.log(`${result.success ? 'pass' : 'FAIL'}  ${String(intent.id).padStart(2)}  ${titleOf(intent).slice(0, 50)}  ${[...result.failures, ...result.violations].join('; ')}`);
    }
  }),
);
results.sort((a, b) => a.intent.id - b.intent.id);

const turns = results.flatMap((r) => r.turns);
const usages = turns.map((t) => t.usage).filter(Boolean);
const sum = (list) => list.reduce((a, b) => a + b, 0);
const round = (n, digits = 1) => Number(n.toFixed(digits));
const at = (list, share) => [...list].sort((a, b) => a - b)[Math.max(0, Math.ceil(list.length * share) - 1)] ?? 0;
const unpriced = [...new Set(usages.map((u) => u.model).filter((model) => !PRICES[model]))];
const cost = sum(usages.map((u) => (PRICES[u.model] ? (u.input * PRICES[u.model].input + u.output * PRICES[u.model].output) / 1e6 : 0)));

const summary = {
  date: new Date().toISOString(),
  models: [...new Set(usages.map((u) => u.model))],
  intents: results.length,
  task_success_percent: round((100 * results.filter((r) => r.success).length) / results.length),
  constraint_violations: sum(results.map((r) => r.violations.length)),
  average_tool_calls: round(sum(turns.map((t) => t.tools.length)) / results.length),
  latency_ms_per_turn: { p50: at(turns.map((t) => t.ms), 0.5), p95: at(turns.map((t) => t.ms), 0.95) },
  busy_retries: retries,
  tokens: { input: sum(usages.map((u) => u.input)), output: sum(usages.map((u) => u.output)) },
  cost_usd: { total: round(cost, 4), per_intent: round(cost / results.length, 5) },
  ...(unpriced.length > 0 && { cost_is_missing_models: unpriced }),
};
console.log(JSON.stringify(summary, null, 2));

const folder = new URL('./results/', import.meta.url);
await mkdir(folder, { recursive: true });
const failed = results.filter((r) => !r.success);
const table = [
  `# Eval: ${values.name}`, '', `Run on ${summary.date} with ${summary.models.join(', ') || 'no model'}.`, '',
  '| Measure | Result |', '|---|---|',
  `| Task success | ${summary.task_success_percent}% of ${summary.intents} intents |`,
  `| Constraint violations | ${summary.constraint_violations} |`,
  `| Average tool calls per intent | ${summary.average_tool_calls} |`,
  `| Latency per turn | p50 ${summary.latency_ms_per_turn.p50} ms, p95 ${summary.latency_ms_per_turn.p95} ms |`,
  `| Times it waited because the LLM was busy | ${summary.busy_retries} |`,
  `| Cost | $${summary.cost_usd.total} in total, $${summary.cost_usd.per_intent} per intent |`, '',
  '## Failures', '', ...(failed.length ? failed.map((r) => `- ${r.intent.id} "${titleOf(r.intent)}": ${[...r.failures, ...r.violations].join('; ')}`) : ['None.']), '',
].join('\n');
await writeFile(new URL(`${values.name}.md`, folder), table);
await writeFile(new URL(`${values.name}.json`, folder), `${JSON.stringify({ summary, results }, null, 1)}\n`);
