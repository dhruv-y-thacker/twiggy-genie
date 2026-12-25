// A small client for any OpenAI-compatible chat API. Change provider by editing .env.
import { setTimeout as wait } from 'node:timers/promises';
import { deadline } from '../deadline.js';
import { AppError } from '../errors.js';

const ROUNDS = 3;
const MAX_WAIT_MS = 30_000; // longer than this and the user is told to come back instead
const DAILY_COOLDOWN_MS = 15 * 60_000;
const REQUEST_TIMEOUT_MS = 30_000;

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

/** Gemini puts the waiting time and the kind of limit in the body, not in a header. */
async function readFailure(response) {
  const body = await response.text();
  const quota = body.match(/"quotaId":\s*"([^"]+)"/)?.[1];
  const delay = Number(response.headers.get('retry-after') ?? body.match(/"retryDelay":\s*"([\d.]+)s"/)?.[1]);
  const error = new Error(`LLM answered ${response.status}: ${quota ?? body.slice(0, 300)}`);
  error.status = response.status;
  error.daily = /per_?day/i.test(quota ?? '');
  error.retryAfterMs = delay * 1000 || 0;
  return error;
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

export function createLlm({ apiKey, baseUrl, models, reasoningEffort, timeoutMs = REQUEST_TIMEOUT_MS, sleep = wait, now = Date.now }) {
  // Shared by all users: once a model says "too many requests", nobody asks it again until its time is up.
  const cooldowns = new Map();
  const cooldownLeft = (model) => Math.max((cooldowns.get(model)?.until ?? 0) - now(), 0);

  const url = `${baseUrl.replace(/\/$/, '')}/chat/completions`;

  async function request(model, options) {
    const limit = deadline(timeoutMs, options.signal);
    try {
      return await stream(model, { ...options, signal: limit.signal });
    } finally {
      limit.clear();
    }
  }

  async function stream(model, { messages, tools, onText, signal }) {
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
      signal,
    });
    if (!response.ok) throw await readFailure(response);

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
    /** One model reply. If a model fails, the next one is tried at once: each has its own quota. Then we wait and go round again. */
    async chat({ messages, tools, onText, onWait, signal }) {
      if (!apiKey) throw new AppError(503, 'CHAT_UNAVAILABLE', 'Genie is not set up yet. Add LLM_API_KEY to the server.');

      let started = false;
      const markText = (piece) => {
        started = true;
        onText?.(piece);
      };
      let lastError;
      let left = models;
      for (let round = 1; round <= ROUNDS && left.length > 0 && !started; round += 1) {
        const waits = [];
        for (const model of left) {
          if (cooldownLeft(model) > 0) {
            waits.push(cooldownLeft(model));
            continue;
          }
          try {
            return await request(model, { messages, tools, onText: markText, signal });
          } catch (error) {
            lastError = error;
            if (signal?.aborted) throw error;
            const pause = error.retryAfterMs || 500 * 2 ** round;
            if (error.status === 429) cooldowns.set(model, { until: now() + (error.daily ? DAILY_COOLDOWN_MS : pause), daily: error.daily });
            // The user has already seen half a sentence, so starting again would repeat it.
            if (started) break;
            if (error.status !== undefined && !isTemporary(error.status)) left = left.filter((other) => other !== model);
            else waits.push(error.daily ? DAILY_COOLDOWN_MS : pause);
          }
        }
        const pause = Math.min(...waits);
        if (started || round === ROUNDS || pause > MAX_WAIT_MS) break; // with nothing to wait for, pause is Infinity
        onWait?.(pause);
        await sleep(pause, undefined, { signal });
      }

      console.error('LLM failed:', lastError?.message ?? 'every model is cooling down');
      const limited = models.filter((model) => cooldownLeft(model) > 0);
      if (limited.length > 0 && (!lastError || lastError.status === 429)) {
        const seconds = Math.ceil(Math.min(...limited.map(cooldownLeft)) / 1000);
        if (limited.every((model) => cooldowns.get(model).daily)) {
          throw new AppError(503, 'LLM_QUOTA', 'Genie has used up its free answers for today. Your cart and orders still work.', { retry_after_seconds: seconds });
        }
        throw new AppError(503, 'LLM_BUSY', `Genie is getting a lot of messages. Please try again in ${seconds} seconds.`, { retry_after_seconds: seconds });
      }
      if (lastError?.status === 429) throw new AppError(503, 'LLM_BUSY', 'Genie is getting a lot of messages. Please try again.', { retry_after_seconds: 1 });
      throw new AppError(502, 'LLM_FAILED', 'Genie could not answer just now. Please try again.', { retry_after_seconds: 3 });
    },
  };
}
