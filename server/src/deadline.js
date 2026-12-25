/**
 * A signal that aborts after `ms`, or as soon as `parent` does. Call `clear` when the work is done.
 * Not AbortSignal.any with AbortSignal.timeout: in Node 22 the garbage collector can remove that pair,
 * and then the time limit never fires.
 */
export function deadline(ms, parent) {
  const controller = new AbortController();
  const stop = () => controller.abort(parent?.reason);
  const timer = setTimeout(() => controller.abort(new Error(`Took longer than ${ms} ms`)), ms);
  if (parent?.aborted) stop();
  else parent?.addEventListener('abort', stop, { once: true });
  return {
    signal: controller.signal,
    clear() {
      clearTimeout(timer);
      parent?.removeEventListener('abort', stop);
    },
  };
}
