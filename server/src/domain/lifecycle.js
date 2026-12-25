// Order status as a pure function of time. If the server sleeps or restarts,
// the next look at the order catches up on every step it missed.

export const STAGES = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];
export const ALL_STATUSES = [...STAGES, 'CANCELLED'];

export const FINISHED = ['DELIVERED', 'CANCELLED'];

// Once the kitchen starts cooking, it is too late.
export const CANCELLABLE = ['PLACED', 'ACCEPTED'];

export function startOrder(now, stageMs) {
  return { status: 'PLACED', history: [{ status: 'PLACED', at: now }], nextStatusAt: new Date(now.getTime() + stageMs) };
}

/** Returns the steps that are due, or null if nothing has changed. */
export function catchUp({ status, nextStatusAt }, now, stageMs) {
  const steps = [];
  let current = status;
  let next = nextStatusAt;
  while (next && next <= now) {
    current = STAGES[STAGES.indexOf(current) + 1];
    steps.push({ status: current, at: next });
    next = current === STAGES.at(-1) ? null : new Date(next.getTime() + stageMs);
  }
  return steps.length > 0 ? { status: current, nextStatusAt: next, steps } : null;
}
