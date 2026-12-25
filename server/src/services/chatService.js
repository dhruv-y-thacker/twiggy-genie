import { randomUUID } from 'node:crypto';
import { setLimits } from '../agent/gates.js';
import { deadline } from '../deadline.js';
import { runTurn } from '../agent/loop.js';
import { buildSystemPrompt } from '../agent/prompt.js';
import { readStatedLimits } from '../domain/statedLimits.js';
import { isClearYes } from '../domain/yes.js';
import { AppError } from '../errors.js';

const TURN_LIMIT_MS = 100_000;
const LOCK_MS = TURN_LIMIT_MS + 20_000; // longer than a turn, so two turns can never overlap
const KEEP_TURNS = 12;
const FULL_RESULT_TURNS = 2;

const newState = () => ({ turn: 0, limits: { diet: null, allergens: [], maxTotal: null }, pending: null, ordered: false });
const busy = () => new AppError(409, 'CHAT_BUSY', 'Genie is still answering your last message.');

/** Keeps recent turns, and shortens old tool results. They cost tokens and their prices may be out of date. */
export function trimHistory(messages) {
  const starts = messages.flatMap((message, i) => (message.role === 'user' ? [i] : []));
  const from = starts.at(-KEEP_TURNS) ?? 0;
  const fullFrom = starts.at(-FULL_RESULT_TURNS) ?? 0;
  return messages
    .map((message, i) =>
      message.role === 'tool' && i < fullFrom ? { ...message, content: '{"note":"Old result removed. Call the tool again."}' } : message,
    )
    .slice(from);
}

export function createChatService({ conversations, cartService, tokenService, llm, connectTools }) {
  return {
    /** What the website needs to redraw a chat after a reload. */
    async history(user) {
      const conversation = await conversations.find(user._id);
      const messages = (conversation?.messages ?? [])
        .filter((message) => message.role !== 'tool' && message.content)
        .map(({ role, content }) => ({ role, text: content }));
      return { messages, limits: conversation?.state?.limits ?? newState().limits };
    },

    async reset(user) {
      if (!(await conversations.remove(user._id))) throw busy();
    },

    /** Answers one message. Progress goes out through `emit(event, data)`. */
    async send(user, text, { emit, signal, mcpUrl }) {
      const lockId = randomUUID();
      const conversation = await conversations.lock(user._id, lockId, new Date(Date.now() + LOCK_MS));
      if (!conversation) throw busy();

      const state = conversation.state ?? newState();
      const history = trimHistory(conversation.messages ?? []);
      const limit = deadline(TURN_LIMIT_MS, signal);
      let token;
      let tools;
      try {
        const stated = readStatedLimits(text);
        state.turn += 1;
        setLimits(state, stated);
        if (stated.unchecked.length > 0) state.pending = null;
        history.push({ role: 'user', content: text });
        emit('limits', state.limits);

        // A short-lived token of the user's own, so Genie has exactly the user's rights and no more.
        token = await tokenService.issue(user._id, 'mcp', LOCK_MS);
        tools = await connectTools({ url: mcpUrl, token });
        const usage = await runTurn({
          llm,
          tools,
          history,
          state,
          systemPrompt: buildSystemPrompt({ user, state, unchecked: stated.unchecked, cart: await cartService.view(user) }),
          saidYes: isClearYes(text),
          budget: user.budget,
          emit,
          signal: limit.signal,
        });
        emit('limits', state.limits);
        emit('done', usage);
      } catch (error) {
        history.push({ role: 'assistant', content: 'Sorry, I could not finish that. Please try again.' });
        if (limit.signal.aborted) throw new AppError(504, 'CHAT_STOPPED', 'That took too long. Please try again.', { retry_after_seconds: 1 });
        throw error;
      } finally {
        limit.clear();
        await conversations.save(user._id, lockId, { messages: history, state });
        await tools?.close().catch(() => {});
        if (token) await tokenService.revoke(token);
      }
    },
  };
}
