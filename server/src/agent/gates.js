// Code that stands between the LLM and the tools. The LLM proposes a call; this file decides
// what is really sent. Pure functions over the conversation state.
import { normalizeAllergens } from '../domain/allergens.js';
import { tightenProfile } from '../domain/guardrails.js';
import { mergeLimits } from '../domain/statedLimits.js';

const TAKES_LIMITS = new Set(['search_restaurants', 'add_to_cart', 'preview_order']);
const CHANGES_CART = new Set(['add_to_cart', 'update_cart_item', 'clear_cart']);

const lower = (a, b) => Math.min(a ?? Infinity, b ?? Infinity);

/** Changes the chat's limits. A preview made under the old limits no longer counts, so "wait, I'm allergic to soy" stops the order. */
export function setLimits(state, stated) {
  const next = mergeLimits(state.limits, stated);
  if (JSON.stringify(next) !== JSON.stringify(state.limits)) state.pending = null;
  state.limits = next;
}

/** Remembers allergens the LLM understood from wording our patterns missed ("prawns make me sick"). */
export function learnLimits(state, args) {
  if (!Array.isArray(args.exclude_allergens)) return;
  const { allergens } = normalizeAllergens(args.exclude_allergens.filter((name) => typeof name === 'string'));
  setLimits(state, { allergens });
}

/** Adds the chat's limits to a call, whether or not the LLM remembered them. */
function addLimits(name, args, { diet, allergens, maxTotal }, budget) {
  if (!TAKES_LIMITS.has(name)) return args;
  const result = { ...args };
  if (allergens.length > 0) result.exclude_allergens = [...new Set([...(args.exclude_allergens ?? []), ...allergens])];
  if (diet) result.diet = tightenProfile({ diet, allergens: [] }, { diet: args.diet }).diet;
  const field = name === 'preview_order' ? 'max_total' : name === 'search_restaurants' ? 'max_price' : null;
  if (field && maxTotal) result[field] = lower(args[field], maxTotal);
  // The usual budget only warns. An LLM likes to send it as a hard limit, which would hide dishes.
  else if (field && args[field] === budget) delete result[field];
  return result;
}

/**
 * Returns `{ args }` to run the call, or `{ refusal }` to stop it.
 * place_order runs only when the preview was shown in an earlier turn and this message is a clear yes.
 */
export function checkCall(state, name, args, { saidYes, budget }) {
  if (name !== 'place_order') return { args: addLimits(name, args, state.limits, budget) };

  const { pending, turn } = state;
  if (!pending) return { refusal: { code: 'PREVIEW_REQUIRED', message: 'Call preview_order and show it to the user first.' } };
  const askedInTurn = pending.highValueTurn ?? pending.turn;
  if (askedInTurn >= turn || !saidYes) {
    return { refusal: { code: 'WAIT_FOR_YES', message: 'Show the preview and stop. The user has to answer with a clear yes first.' } };
  }
  // Both values come from our own record, so the LLM cannot mistype an id or skip the second question.
  return { args: { confirmation_id: pending.confirmationId, acknowledge_high_value: pending.highValueTurn !== null } };
}

/** Updates the state after a call. `error` is the tool's error, if any. */
export function recordResult(state, name, { result, error }) {
  if (name === 'preview_order') {
    state.pending = error
      ? null
      : { confirmationId: result.confirmation_id, total: result.total, turn: state.turn, highValueTurn: null };
  } else if (CHANGES_CART.has(name) && !error) {
    state.pending = null;
  } else if (name === 'place_order') {
    if (error?.code === 'HIGH_VALUE_CONFIRMATION_REQUIRED') state.pending.highValueTurn = state.turn;
    else if (error?.code !== 'WAIT_FOR_YES') state.pending = null;
    // A price limit belongs to one order. Diet and allergens stay for the whole chat.
    if (!error) {
      state.limits.maxTotal = null;
      state.ordered = true;
    }
  }
}
