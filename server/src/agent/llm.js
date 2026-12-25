// A small client for any OpenAI-compatible chat API. Change provider by editing .env.
import { setTimeout as wait } from 'node:timers/promises';
import { AppError } from '../errors.js';

const ATTEMPTS_PER_MODEL = 3;
const MAX_WAIT_MS = 10_000;
const REQUEST_TIMEOUT_MS = 45_000;

const isTemporary = (status) => status === 408 || status === 429 || status >= 500;

/** Yields the JSON payload of each server-sent event. */
async function* readEvents(body) {
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of body) {
    buffer += decoder.decode(chunk, { stream: true });
    const lines = buffer.split(/\r?\n/);
    buffer = lines.pop();
    for (const line of lines) {
      const data = line.startsWith('data:') ? line.slice(5).trim() : '';
      if (data && data !== '[DONE]') yield JSON.parse(data);
    }
  }
}

/**
 * Joins streamed pieces of tool calls. Fields we do not know are kept as they are, because some
 * providers (Gemini) attach a signature that has to be sent back with the call.
 */
function mergeToolCall(calls, { index, function: fn = {}, ...rest }) {
  // Gemini may send several complete calls without an index: a new id then means a new call.
  const sameId = rest.id ? calls.findIndex((call) => call.id === rest.id) : -1;
  const position = index ?? (sameId >= 0 ? sameId : rest.id ? calls.length : Math.max(calls.length - 1, 0));
  const call = (calls[position] ??= { type: 'function', function: { name: '', arguments: '' } });
  for (const [key, value] of Object.entries(rest)) if (value) call[key] = value;
  if (fn.name) call.function.name = fn.name;
  call.function.arguments += fn.arguments ?? '';
}

export function createLlm({ apiKey, baseUrl, models, reasoningEffort, fetch = globalThis.fetch, sleep = wait }) {
  const url = `${baseUrl.replace(/\/$/, '')}/chat/completions`;

  async function request(model, { messages, tools, onText, signal }) {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        messages,
        stream: true,
        stream_options: { include_usage: true },
        ...(tools?.length && { tools }),
        ...(reasoningEffort && { reasoning_effort: reasoningEffort }),
      }),
      signal: AbortSignal.any([AbortSignal.timeout(REQUEST_TIMEOUT_MS), ...(signal ? [signal] : [])]),
    });
    if (!response.ok) {
      const error = new Error(`LLM answered ${response.status}: ${(await response.text()).slice(0, 300)}`);
      error.status = response.status;
      error.retryAfterMs = Number(response.headers.get('retry-after')) * 1000 || 0;
      throw error;
    }

    let text = '';
    const calls = [];
    const usage = { input: 0, output: 0 };
    for await (const event of readEvents(response.body)) {
      if (event.usage) {
        usage.input = event.usage.prompt_tokens ?? 0;
        // Counted from the total, so hidden thinking tokens are included in the cost.
        usage.output = Math.max((event.usage.total_tokens ?? 0) - usage.input, event.usage.completion_tokens ?? 0);
      }
      const delta = event.choices?.[0]?.delta;
      if (delta?.content) {
        text += delta.content;
        onText?.(delta.content);
      }
      for (const piece of delta?.tool_calls ?? []) mergeToolCall(calls, piece);
    }
    const toolCalls = calls.filter(Boolean).map((call, i) => ({ ...call, id: call.id || `call_${Date.now()}_${i}` }));
    if (!text && toolCalls.length === 0) {
      const error = new Error('LLM sent an empty reply');
      error.status = 502;
      throw error;
    }
    const message = { role: 'assistant', content: text || null };
    if (toolCalls.length > 0) message.tool_calls = toolCalls;
    return { message, usage, model };
  }

  return {
    /** One model reply. Retries temporary failures, then tries the fallback model. */
    async chat({ messages, tools, onText, signal }) {
      if (!apiKey) throw new AppError(503, 'CHAT_UNAVAILABLE', 'Genie is not set up yet. Add LLM_API_KEY to the server.');

      let started = false;
      const markText = (piece) => {
        started = true;
        onText?.(piece);
      };
      let lastError;
      for (const model of models) {
        for (let attempt = 1; attempt <= ATTEMPTS_PER_MODEL; attempt += 1) {
          try {
            return await request(model, { messages, tools, onText: markText, signal });
          } catch (error) {
            lastError = error;
            if (signal?.aborted) throw error;
            // The user has already seen half a sentence, so starting again would repeat it.
            if (started) break;
            const temporary = error.status === undefined || isTemporary(error.status);
            if (!temporary || attempt === ATTEMPTS_PER_MODEL) break;
            await sleep(Math.min(error.retryAfterMs || 500 * 2 ** attempt, MAX_WAIT_MS));
          }
        }
        if (started) break;
      }
      console.error('LLM failed:', lastError.message);
      if (lastError.status === 429) throw new AppError(503, 'LLM_BUSY', 'Genie is busy right now. Please try again in a minute.');
      throw new AppError(502, 'LLM_FAILED', 'Genie could not answer. Please try again.');
    },
  };
}
