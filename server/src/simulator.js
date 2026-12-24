const TICK_MS = 2000;

/** Moves orders along while the server is awake. Safe on several servers: each move checks the old status. */
export function startSimulator(orderService, { tickMs = TICK_MS } = {}) {
  let timer;
  let stopped = false;

  async function tick() {
    try {
      await orderService.advanceDue();
    } catch (error) {
      console.error('Simulator tick failed:', error.message);
    }
    // Scheduled after the work, so a slow tick can never overlap the next one.
    if (!stopped) timer = setTimeout(tick, tickMs);
  }

  timer = setTimeout(tick, tickMs);
  return function stop() {
    stopped = true;
    clearTimeout(timer);
  };
}
