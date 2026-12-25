const HEARTBEAT_MS = 15_000;

/** Opens a server-sent event stream. The heartbeat keeps proxies from closing a quiet one. */
export function openStream(res) {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
  res.flushHeaders();
  const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);
  const closed = new AbortController();
  res.on('close', () => {
    clearInterval(heartbeat);
    closed.abort();
  });
  return {
    signal: closed.signal,
    send: (event, data) => {
      if (!res.writableEnded && !res.destroyed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    },
    end: () => res.end(),
  };
}
