import { rupees } from '../options.js';

/** Drawn from the server's preview, not from the LLM's words, so the amounts are always the real ones. */
export function PreviewCard({ preview, active, onAnswer }) {
  return (
    <article className="card preview">
      <h3>Check your order</h3>
      <p><strong>{preview.restaurant.name}</strong> · about {preview.eta_minutes} min</p>
      <ul className="lines">
        {preview.items.map((item) => (
          <li key={item.dish_id}><span>{item.quantity} × {item.name}</span><span>{rupees(item.line_total)}</span></li>
        ))}
        <li className="total"><span>Total</span><span>{rupees(preview.total)}</span></li>
      </ul>
      <p className="hint">To {preview.delivery_address}</p>
      {preview.warnings.map((warning) => <p key={warning} className="warning">{warning}</p>)}
      {preview.needs_second_confirmation && <p className="warning">This is above ₹2,000, so Genie will ask you twice.</p>}
      {active && (
        <div className="row">
          <button className="button" onClick={() => onAnswer('Yes, place the order')}>Yes, place it</button>
          <button className="button quiet" onClick={() => onAnswer('No, do not place it')}>Not now</button>
        </div>
      )}
    </article>
  );
}
