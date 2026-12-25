export class ApiError extends Error {
  constructor({ code, message, details }, status) {
    super(details?.length ? details.map((d) => `${d.field}: ${d.message}`).join('. ') : message);
    this.code = code;
    this.status = status;
    this.retryAfter = details?.retry_after_seconds;
  }
}

const fallback = { code: 'NETWORK', message: 'Could not reach Twiggy. Check your connection and try again.' };

async function send(method, path, body, signal) {
  let response;
  try {
    response = await fetch(path, {
      method,
      signal,
      headers: body === undefined ? {} : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new ApiError(fallback, 0);
  }
  if (response.ok) return response;
  const { error } = await response.json().catch(() => ({ error: fallback }));
  throw new ApiError(error ?? fallback, response.status);
}

const json = async (...args) => {
  const response = await send(...args);
  return response.status === 204 ? null : response.json();
};

export const api = {
  get: (path) => json('GET', path),
  post: (path, body = {}) => json('POST', path, body),
  put: (path, body) => json('PUT', path, body),
  patch: (path, body) => json('PATCH', path, body),
  remove: (path) => json('DELETE', path),
};

/** Sends a chat message and calls `onEvent(event, data)` as each piece arrives. EventSource cannot send a POST. */
export async function streamChat(message, onEvent, signal) {
  const response = await send('POST', '/api/chat', { message }, signal);
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let finished = false;
  for (;;) {
    const { done, value } = await reader.read().catch((error) => {
      if (error.name === 'AbortError') throw error;
      throw new ApiError(fallback, 0);
    });
    if (done) break;
    buffer += value;
    const blocks = buffer.split('\n\n');
    buffer = blocks.pop();
    for (const block of blocks) {
      const event = block.match(/^event: (.*)$/m)?.[1];
      if (!event) continue;
      if (event === 'done' || event === 'error') finished = true;
      onEvent(event, JSON.parse(block.match(/^data: (.*)$/m)[1]));
    }
  }
  if (!finished) throw new ApiError({ code: 'CUT_OFF', message: 'The connection dropped before Genie finished. Please try again.' }, 0);
}
