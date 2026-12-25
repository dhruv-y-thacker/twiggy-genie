const NAMES = {
  search_restaurants: ['Searching', 'Searched restaurants'],
  get_menu: ['Reading the menu', 'Read the menu'],
  add_to_cart: ['Adding to cart', 'Added to cart'],
  update_cart_item: ['Changing the cart', 'Changed the cart'],
  clear_cart: ['Clearing the cart', 'Cleared the cart'],
  view_cart: ['Checking the cart', 'Checked the cart'],
  preview_order: ['Preparing the preview', 'Prepared the preview'],
  place_order: ['Placing the order', 'Placed the order'],
  track_order: ['Checking the order', 'Checked the order'],
  cancel_order: ['Cancelling the order', 'Cancelled the order'],
};

function summary({ name, result, error, running }) {
  const [now, done] = NAMES[name] ?? [name, name];
  if (running) return `${now}…`;
  if (error) return error.code === 'WAIT_FOR_YES' ? 'Waiting for your yes' : `Stopped: ${error.message}`;
  if (name === 'search_restaurants') return `${done}: ${result.total_dishes} safe dishes in ${result.total_restaurants} places`;
  return done;
}

/** Shows what Genie really did. Open a line to see what was sent and what came back. */
export function ToolTrace({ calls }) {
  return (
    <ul className="trace" aria-label="What Genie did">
      {calls.map((call) => (
        <li key={call.id} className={call.error ? 'stopped' : ''}>
          <details>
            <summary>{summary(call)}{call.ms !== undefined && <span className="ms">{call.ms} ms</span>}</summary>
            <pre tabIndex={0}>{`${call.name}(${JSON.stringify(call.args, null, 2)})\n\n${JSON.stringify(call.result ?? call.error ?? 'running', null, 2)}`}</pre>
          </details>
        </li>
      ))}
    </ul>
  );
}
