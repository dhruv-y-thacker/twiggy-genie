// The agent: ask the LLM, run the tools it wants through the gates, repeat until it replies.
import { claimsOrder } from '../domain/claims.js';
import { AppError } from '../errors.js';
import { checkCall, learnLimits, recordResult } from './gates.js';

export const MAX_ROUNDS = 8;

/** What to say if the LLM fails right after a tool worked. A placed order must never end in "please try again". */
const FACTS = {
  preview_order: (r) =>
    `Your order from ${r.restaurant.name}: ${r.items.map((i) => `${i.quantity} x ${i.name}`).join(', ')}. Total ₹${r.total}, about ${r.eta_minutes} minutes. Shall I place it?`,
  place_order: (r) => `Your order from ${r.restaurant.name} is placed. Total ₹${r.total}, about ${r.eta_minutes} minutes.`,
  cancel_order: (r) => `Your order from ${r.restaurant.name} is cancelled.`,
};

function parseArgs(raw) {
  try {
    const args = JSON.parse(raw || '{}');
    return args !== null && typeof args === 'object' && !Array.isArray(args) ? args : null;
  } catch {
    return null;
  }
}

/**
 * Runs one user turn. `history` and `state` are updated as work completes, so a failure half-way
 * still leaves a true record of what was done.
 */
export async function runTurn({ llm, tools, history, state, systemPrompt, saidYes, budget, emit, signal }) {
  const usage = { input: 0, output: 0, llm_calls: 0, tool_calls: 0, model: null };
  let fact = null;

  async function runTool(call) {
    const { name } = call.function;
    const started = Date.now();
    let args = parseArgs(call.function.arguments);
    let outcome;

    if (!tools.names.has(name)) outcome = { error: { code: 'UNKNOWN_TOOL', message: `There is no tool ${name}.` } };
    else if (!args) outcome = { error: { code: 'INVALID_INPUT', message: 'Arguments must be a JSON object.' } };
    else {
      learnLimits(state, args);
      const decision = checkCall(state, name, args, { saidYes, budget });
      if (decision.args) args = decision.args;
      emit('tool_start', { id: call.id, name, args });
      outcome = decision.refusal ? { error: decision.refusal } : await tools.call(name, args);
      recordResult(state, name, outcome);
      fact = outcome.result && Object.hasOwn(FACTS, name) ? FACTS[name](outcome.result) : null;
    }
    usage.tool_calls += 1;
    emit('tool_end', { id: call.id, name, args, ms: Date.now() - started, ...outcome });
    return { role: 'tool', tool_call_id: call.id, content: JSON.stringify(outcome.result ?? { error: outcome.error }) };
  }

  /** Runs the same gate and the same tool as an LLM call would. */
  async function placeWithoutLlm() {
    const call = { id: `direct_${state.turn}`, type: 'function', function: { name: 'place_order', arguments: '{}' } };
    const { total } = state.pending;
    await runTool(call);
    if (state.pending) fact = `The total is ₹${total}, which is high. Shall I really place this order?`;
  }

  for (let round = 0; ; round += 1) {
    signal?.throwIfAborted();
    // After the last round the LLM gets no tools, so it has to answer with what it knows.
    const outOfRounds = round >= MAX_ROUNDS;
    let reply;
    try {
      reply = await llm.chat({
        messages: [{ role: 'system', content: systemPrompt }, ...history],
        tools: outOfRounds ? undefined : tools.definitions,
        onText: (delta) => emit('text', { delta }),
        onWait: (ms) => emit('waiting', { seconds: Math.ceil(ms / 1000) }),
        signal,
      });
    } catch (error) {
      if (!(error instanceof AppError)) throw error;
      // The LLM is down, but a clear yes to a preview on screen needs no LLM.
      if (usage.tool_calls === 0 && saidYes && state.pending) await placeWithoutLlm();
      if (!fact) throw error;
      emit('text', { delta: fact });
      history.push({ role: 'assistant', content: fact });
      return usage;
    }
    usage.llm_calls += 1;
    usage.input += reply.usage.input;
    usage.output += reply.usage.output;
    usage.model = reply.model;

    const calls = outOfRounds ? [] : (reply.message.tool_calls ?? []);
    if (calls.length === 0) {
      let text = reply.message.content ?? '';
      if (claimsOrder(text) && !state.ordered) {
        const correction = '\n\nTo be clear: nothing has been ordered yet. I place an order only after you have seen the preview and said yes.';
        emit('text', { delta: correction });
        text += correction;
      }
      history.push({ role: 'assistant', content: text });
      return usage;
    }
    // One at a time and in order: "add" then "preview" must not race.
    const results = [];
    for (const call of calls) results.push(await runTool(call));
    // Saved together, because an LLM rejects a history with a call that has no result.
    history.push(reply.message, ...results);
    if (reply.message.content) emit('text', { delta: '\n\n' });
  }
}
