import { rupees } from '../options.js';

export function CartPanel({ cart, error, disabled, onQuantity }) {
  return (
    <aside className="cart" aria-label="Cart">
      <h2>Cart</h2>
      {error && <p className="error" role="alert">{error}</p>}
      {!cart?.items.length ? (
        <p className="hint">Nothing here yet.</p>
      ) : (
        <>
          <p>{cart.restaurant.name} · about {cart.eta_minutes} min</p>
          <ul className="lines">
            {cart.items.map((item) => (
              <li key={item.dish_id}>
                <span>{item.name}</span>
                <span className="quantity">
                  <button aria-label={`One less ${item.name}`} disabled={disabled} onClick={() => onQuantity(item.dish_id, item.quantity - 1)}>−</button>
                  {item.quantity}
                  <button aria-label={`One more ${item.name}`} disabled={disabled} onClick={() => onQuantity(item.dish_id, item.quantity + 1)}>+</button>
                </span>
                <span>{rupees(item.line_total)}</span>
              </li>
            ))}
            <li className="total"><span>Total</span><span /><span>{rupees(cart.total)}</span></li>
          </ul>
          {cart.warnings.map((warning) => <p key={warning} className="warning">{warning}</p>)}
        </>
      )}
    </aside>
  );
}
