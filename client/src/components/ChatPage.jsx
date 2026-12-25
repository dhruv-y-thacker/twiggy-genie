import { useCallback, useEffect, useRef, useState } from 'react';
import { api, streamChat } from '../api.js';
import { ALLERGENS, DIETS, labelOf, rupees } from '../options.js';
import { CartPanel } from './CartPanel.jsx';
import { Failure } from './Failure.jsx';
import { OrderCard } from './OrderCard.jsx';
import { PreviewCard } from './PreviewCard.jsx';
import { ToolTrace } from './ToolTrace.jsx';

const IDEAS = ['Something spicy under ₹300, within 30 minutes', 'A light lunch', 'Biryani for two', 'Kuch meetha chahiye'];
const CART_TOOLS = new Set(['add_to_cart', 'update_cart_item', 'clear_cart', 'view_cart', 'preview_order', 'place_order']);

/** Applies one stream event to Genie's message. */
function applyEvent(message, event, data) {
  if (event === 'text') return { ...message, waiting: 0, text: message.text + data.delta };
  if (event === 'tool_start') return { ...message, waiting: 0, calls: [...message.calls, { ...data, running: true }] };
  if (event === 'waiting') return { ...message, waiting: data.seconds };
  if (event === 'error') return { ...message, waiting: 0, error: data };
  if (event !== 'tool_end') return message;

  const known = message.calls.some((call) => call.id === data.id);
  const next = { ...message, calls: known ? message.calls.map((call) => (call.id === data.id ? data : call)) : [...message.calls, data] };
  if (data.name === 'preview_order') next.preview = data.result ?? null;
  if (data.name === 'place_order' && data.result) next.order = data.result;
  // The amount was too high for one yes: show the buttons again.
  if (data.error?.code === 'HIGH_VALUE_CONFIRMATION_REQUIRED') next.askAgain = true;
  return next;
}

export function ChatPage({ user, active }) {
  const [messages, setMessages] = useState([]);
  const [limits, setLimits] = useState(null);
  const [cart, setCart] = useState(null);
  const [cartError, setCartError] = useState('');
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [canConfirm, setCanConfirm] = useState(false);
  const end = useRef(null);

  const loadCart = useCallback(() => api.get('/api/cart').then(setCart, () => {}), []);

  useEffect(() => {
    api.get('/api/chat').then((body) => {
      setMessages((now) => (now.length ? now : body.messages.map((m) => ({ ...m, calls: [] }))));
      setLimits(body.limits);
    }, () => {});
  }, []);
  // An assistant such as Cursor may have changed the cart meanwhile.
  useEffect(() => { if (active) loadCart(); }, [active, loadCart]);
  useEffect(() => { if (active) end.current?.scrollIntoView({ block: 'end' }); }, [messages, active]);

  async function send(text) {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setCanConfirm(false);
    setDraft('');
    setMessages((now) => [...now, { role: 'user', text: message, calls: [] }, { role: 'assistant', text: '', calls: [] }]);
    const update = (event, data) => {
      if (event === 'limits') return setLimits(data);
      if (event === 'tool_end') {
        if (CART_TOOLS.has(data.name) && data.result) loadCart();
        if (data.name === 'preview_order') setCanConfirm(Boolean(data.result));
        if (data.error?.code === 'HIGH_VALUE_CONFIRMATION_REQUIRED') setCanConfirm(true);
      }
      return setMessages((now) => [...now.slice(0, -1), applyEvent(now.at(-1), event, data)]);
    };
    try {
      await streamChat(message, update);
    } catch (error) {
      update('error', { message: error.message, retry_after_seconds: error.retryAfter ?? 0 });
    }
    setBusy(false);
  }

  async function changeQuantity(dishId, quantity) {
    setCartError('');
    setCanConfirm(false); // the preview no longer matches
    try {
      setCart(await api.put(`/api/cart/items/${dishId}`, { quantity }));
    } catch (error) {
      setCartError(error.message);
    }
  }

  async function newChat() {
    try {
      await api.remove('/api/chat');
      setMessages([]);
      setCanConfirm(false);
      setLimits(null);
    } catch (error) {
      setCartError(error.message);
    }
  }

  const stated = limits && [
    limits.diet && labelOf(DIETS, limits.diet),
    ...limits.allergens.map((a) => `No ${labelOf(ALLERGENS, a).toLowerCase()}`),
    limits.maxTotal && `Up to ${rupees(limits.maxTotal)}`,
  ].filter(Boolean);

  return (
    <main className="chat">
      <section className="talk" aria-label="Chat with Genie">
        <div className="messages">
          {messages.length === 0 && (
            <div className="welcome">
              <h1>Hi {user.name.split(' ')[0]}, what are you hungry for?</h1>
              <p>Delivering in {user.address.city}. {labelOf(DIETS, user.diet)}{user.allergens.length > 0 && `, no ${user.allergens.map((a) => labelOf(ALLERGENS, a).toLowerCase()).join(', ')}`}.</p>
              <div className="ideas">{IDEAS.map((idea) => <button key={idea} onClick={() => send(idea)}>{idea}</button>)}</div>
            </div>
          )}
          {messages.map((message, i) => {
            const last = i === messages.length - 1;
            return (
              <div key={i} className={`message ${message.role}`}>
                {message.calls.length > 0 && <ToolTrace calls={message.calls} />}
                {message.text.trim() && <p className="bubble">{message.text.trim()}</p>}
                {last && busy && !message.text && message.role === 'assistant' && <p className="thinking" role="status">{message.waiting ? `Genie is busy. Trying again in about ${message.waiting} seconds…` : 'Genie is thinking…'}</p>}
                {message.preview && <PreviewCard preview={message.preview} active={last && canConfirm && !busy} onAnswer={send} />}
                {message.askAgain && last && canConfirm && !busy && (
                  <button className="button" onClick={() => send('Yes, confirm')}>Yes, I confirm the amount</button>
                )}
                {message.order && <OrderCard order={message.order} />}
                {message.error && <Failure error={message.error} onRetry={last && !busy ? () => send(messages[i - 1].text) : null} />}
              </div>
            );
          })}
          <div ref={end} />
        </div>
        <form className="composer" onSubmit={(event) => { event.preventDefault(); send(draft); }}>
          {stated?.length > 0 && <p className="limits">In this chat: {stated.map((limit) => <span key={limit}>{limit}</span>)}</p>}
          <div className="row">
            <input aria-label="Message to Genie" placeholder="Paneer something, not too spicy…" maxLength={1000} value={draft} onChange={(event) => setDraft(event.target.value)} />
            <button className="button" disabled={busy || !draft.trim()}>Send</button>
          </div>
          {messages.length > 0 && <button type="button" className="link" disabled={busy} onClick={newChat}>Start a new chat</button>}
        </form>
      </section>
      <CartPanel cart={cart} error={cartError} disabled={busy} onQuantity={changeQuantity} />
    </main>
  );
}
