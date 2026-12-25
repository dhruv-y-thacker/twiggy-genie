import { useEffect, useState } from 'react';

const LONG_WAIT = 120;

/** Says what went wrong and offers a retry once it has a chance to work. */
export function Failure({ error, onRetry }) {
  const [left, setLeft] = useState(error.retry_after_seconds ?? 0);
  useEffect(() => {
    if (left <= 0) return undefined;
    const timer = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(timer);
  }, [left]);

  return (
    <div className="failure" role="alert">
      <p>{error.message}</p>
      {onRetry && left <= LONG_WAIT && (
        <button className="button quiet" disabled={left > 0} onClick={onRetry}>{left > 0 ? `Try again in ${left} s` : 'Try again'}</button>
      )}
    </div>
  );
}
