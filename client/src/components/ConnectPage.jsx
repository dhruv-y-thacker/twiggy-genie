import { useState } from 'react';
import { api } from '../api.js';

export function ConnectPage() {
  const [token, setToken] = useState('');
  const [note, setNote] = useState('');
  const url = `${window.location.origin}/mcp`;
  const config = JSON.stringify({ mcpServers: { twiggy: { url, headers: { Authorization: `Bearer ${token || 'YOUR_TOKEN'}` } } } }, null, 2);

  const run = (work, done) => async () => {
    setNote('');
    try {
      await work();
      setNote(done);
    } catch (problem) {
      setNote(problem.message);
    }
  };

  return (
    <main className="page">
      <h1>Order from your own AI assistant</h1>
      <section className="card">
        <p>Create a token and paste the setup below into an assistant that supports MCP, such as Cursor. It gets the same tools and the same safety checks as Genie.</p>
        <div className="row">
          <button className="button" onClick={run(async () => setToken((await api.post('/api/tokens')).token), 'Token created. Copy it now: it is shown only once.')}>Create token</button>
          <button className="button quiet" onClick={run(async () => { await api.remove('/api/tokens'); setToken(''); }, 'All tokens are revoked.')}>Revoke all tokens</button>
        </div>
        <pre tabIndex={0}>{config}</pre>
        <button className="button quiet" disabled={!token} onClick={run(() => navigator.clipboard.writeText(config), 'Copied.')}>Copy setup</button>
        <p className="hint" role="status">{note}</p>
        <p className="hint">Anyone with the token can order as you. Keep it private.</p>
      </section>
    </main>
  );
}
