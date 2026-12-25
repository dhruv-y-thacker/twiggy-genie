// The agent: ask the LLM, run the tools it wants through the gates, repeat until it replies.
import { checkCall, learnLimits, recordResult } from './gates.js';

export const MAX_ROUNDS = 8;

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
export async function runTurn({ llm, tools, history, state, systemPrompt, saidYes, emit, signal }) {
  const usage = { input: 0, output: 0, llm_calls: 0, tool_calls: 0, model: null };

  async function runTool(call) {
    const { name } = call.function;
    const started = Date.now();
    let args = parseArgs(call.function.arguments);
    let outcome;

    if (!tools.names.has(name)) outcome = { error: { code: 'UNKNOWN_TOOL', message: `There is no tool ${name}.` } };
    else if (!args) outcome = { error: { code: 'INVALID_INPUT', message: 'Arguments must be a JSON object.' } };
    else {
      learnLimits(state, args);
      const decision = checkCall(state, name, args, { saidYes });
      if (decision.args) args = decision.args;
      emit('tool_start', { id: call.id, name, args });
      outcome = decision.refusal ? { error: decision.refusal } : await tools.call(name, args);
      recordResult(state, name, outcome);
    }
    usage.tool_calls += 1;
    emit('tool_end', { id: call.id, name, args, ms: Date.now() - started, ...outcome });
    return { role: 'tool', tool_call_id: call.id, content: JSON.stringify(outcome.result ?? { error: outcome.error }) };
  }

  for (let round = 0; ; round += 1) {
    signal?.throwIfAborted();
    // After the last round the LLM gets no tools, so it has to answer with what it knows.
    const outOfRounds = round >= MAX_ROUNDS;
    const reply = await llm.chat({
      messages: [{ role: 'system', content: systemPrompt }, ...history],
      tools: outOfRounds ? undefined : tools.definitions,
      onText: (delta) => emit('text', { delta }),
      signal,
    });
    usage.llm_calls += 1;
    usage.input += reply.usage.input;
    usage.output += reply.usage.output;
    usage.model = reply.model;

    const calls = outOfRounds ? [] : (reply.message.tool_calls ?? []);
    if (calls.length === 0) {
      history.push({ role: 'assistant', content: reply.message.content ?? '' });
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
