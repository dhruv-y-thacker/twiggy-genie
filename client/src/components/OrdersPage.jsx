import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { OrderCard } from './OrderCard.jsx';

export function OrdersPage() {
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    api.get('/api/orders').then((body) => setOrders(body.orders), (problem) => setError(problem.message));
  }, []);

  return (
    <main className="page">
      <h1>Your orders</h1>
      {error && <p className="error" role="alert">{error}</p>}
      {!orders && !error && <p aria-busy="true">Loading…</p>}
      {orders?.length === 0 && <p>No orders yet. <a href="#chat">Ask Genie for something to eat.</a></p>}
      {orders?.map((order) => <OrderCard key={order.order_id} order={order} />)}
    </main>
  );
}
