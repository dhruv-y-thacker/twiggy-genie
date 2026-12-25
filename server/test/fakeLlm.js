import { createServer } from 'node:http';

/**
 * A stand-in for the LLM provider that speaks the real streaming format.
 * `script` holds one entry per request: a string (reply), { tool, args } or a list of them,
 * { status } (an HTTP error), { hang: true } (no answer), or a function of the request that returns one of these.
 */
export async function startFakeLlm() {
  const requests = [];
  let script = [];
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const chunk of req) raw += chunk;
    const body = JSON.parse(raw);
    requests.push(body);
    let step = script.shift() ?? 'Nothing left in the script.';
    if (typeof step === 'function') step = step(body);
    if (step.hang) return undefined;
    if (step.status) return res.writeHead(step.status).end(JSON.stringify(step.body ?? {}));

    res.writeHead(200, { 'content-type': 'text/event-stream' });
    const send = (delta) => res.write(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`);
    if (typeof step === 'string') for (const word of step.split(/(?<= )/)) send({ content: word });
    else {
      [step].flat().forEach(({ tool, args = {} }, index) => {
        const json = typeof args === 'string' ? args : JSON.stringify(args);
        const half = Math.floor(json.length / 2);
        const extra = { extra_content: { google: { thought_signature: `sig-${index}` } } };
        send({ tool_calls: [{ index, id: `c${requests.length}-${index}`, ...extra, function: { name: tool, arguments: json.slice(0, half) } }] });
        send({ tool_calls: [{ index, function: { arguments: json.slice(half) } }] });
      });
    }
    res.write(`data: ${JSON.stringify({ choices: [], usage: { prompt_tokens: 100, completion_tokens: 10, total_tokens: 115 } })}\n\n`);
    return res.end('data: [DONE]\n\n');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    requests,
    play: (...steps) => {
      requests.length = 0;
      script = steps;
    },
    stop: () => new Promise((resolve) => server.close(resolve)),
  };
}

/** Reads a whole event stream into [{ event, data }]. */
export async function readStream(response, until = () => false) {
  const events = [];
  const decoder = new TextDecoder();
  let buffer = '';
  for await (const chunk of response.body) {
    buffer += decoder.decode(chunk, { stream: true });
    const blocks = buffer.split('\n\n');
    buffer = blocks.pop();
    for (const block of blocks) {
      const event = block.match(/^event: (.*)$/m)?.[1];
      if (!event) continue;
      events.push({ event, data: JSON.parse(block.match(/^data: (.*)$/m)[1]) });
      if (until(events.at(-1))) return events;
    }
  }
  return events;
}
