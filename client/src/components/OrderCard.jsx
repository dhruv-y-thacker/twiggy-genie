import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { rupees } from '../options.js';

const STEPS = [
  ['PLACED', 'Placed'],
  ['ACCEPTED', 'Accepted'],
  ['PREPARING', 'Cooking'],
  ['OUT_FOR_DELIVERY', 'On the way'],
  ['DELIVERED', 'Delivered'],
];
const isFinished = (status) => status === 'DELIVERED' || status === 'CANCELLED';

/** One order. Follows its status live until it is finished. */
export function OrderCard({ order: initial }) {
  const [order, setOrder] = useState(initial);
  const [error, setError] = useState('');
  const id = initial.order_id;
  const finished = isFinished(order.status);

  useEffect(() => {
    if (finished) return undefined;
    const events = new EventSource(`/api/orders/${id}/events`);
    events.addEventListener('order', (event) => {
      const latest = JSON.parse(event.data);
      setOrder(latest);
      if (isFinished(latest.status)) events.close(); // or the browser would reconnect for ever
    });
    return () => events.close();
  }, [id, finished]);

  async function cancel() {
    setError('');
    try {
      setOrder(await api.post(`/api/orders/${id}/cancel`));
    } catch (problem) {
      setError(problem.message);
    }
  }

  const reached = STEPS.findIndex(([status]) => status === order.status);
  return (
    <article className="card order">
      <div className="between">
        <strong>{order.restaurant.name}</strong>
        <span>{rupees(order.total)}</span>
      </div>
      <p className="hint">{order.items.map((item) => `${item.quantity} × ${item.name}`).join(', ')}</p>
      {order.status === 'CANCELLED' ? (
        <p className="cancelled" role="status">Cancelled</p>
      ) : (
        <ol className="steps" aria-label="Order status">
          {STEPS.map(([status, label], i) => (
            <li key={status} className={i <= reached ? 'reached' : ''} aria-current={i === reached ? 'step' : undefined}>{label}</li>
          ))}
        </ol>
      )}
      {order.can_cancel && <button className="link" onClick={cancel}>Cancel order</button>}
      {error && <p className="error" role="alert">{error}</p>}
    </article>
  );
}
