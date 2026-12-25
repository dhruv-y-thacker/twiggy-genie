import { useCallback, useEffect, useState } from 'react';
import { api } from './api.js';
import { AuthPage } from './components/AuthPage.jsx';
import { ChatPage } from './components/ChatPage.jsx';
import { ConnectPage } from './components/ConnectPage.jsx';
import { OrdersPage } from './components/OrdersPage.jsx';
import { ProfilePage } from './components/ProfilePage.jsx';

const PAGES = [
  { id: 'chat', label: 'Genie' },
  { id: 'orders', label: 'Orders' },
  { id: 'profile', label: 'Profile' },
  { id: 'connect', label: 'Connect AI' },
];

const readPage = () => PAGES.find(({ id }) => `#${id}` === window.location.hash)?.id ?? 'chat';

export function App() {
  const [user, setUser] = useState(undefined); // undefined: still checking, null: logged out
  const [page, setPage] = useState(readPage);
  const [problem, setProblem] = useState('');

  const loadUser = useCallback(async () => {
    setProblem('');
    try {
      setUser((await api.get('/api/profile')).user);
    } catch (error) {
      if (error.status === 401) setUser(null);
      else setProblem(error.message);
    }
  }, []);

  useEffect(() => {
    loadUser();
    const onHash = () => setPage(readPage());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, [loadUser]);

  if (problem) {
    return (
      <main className="centre">
        <p role="alert">{problem}</p>
        <button className="button" onClick={loadUser}>Try again</button>
      </main>
    );
  }
  if (user === undefined) return <main className="centre" aria-busy="true">Loading…</main>;
  if (user === null) return <AuthPage onLogin={setUser} />;

  async function logOut() {
    await api.post('/api/auth/logout').catch(() => {});
    window.location.hash = '';
    setUser(null);
  }

  return (
    <div className="shell">
      <header className="topbar">
        <a className="brand" href="#chat"><img src="/icon.svg" alt="" width="30" height="30" />Twiggy</a>
        <nav aria-label="Main">
          {PAGES.map(({ id, label }) => (
            <a key={id} href={`#${id}`} aria-current={page === id ? 'page' : undefined}>{label}</a>
          ))}
        </nav>
        <button className="link" onClick={logOut}>Log out</button>
      </header>
      {/* The chat stays mounted, so changing page does not cut off an answer. */}
      <div hidden={page !== 'chat'} className="page-chat"><ChatPage user={user} active={page === 'chat'} /></div>
      {page === 'orders' && <OrdersPage />}
      {page === 'profile' && <ProfilePage user={user} onSaved={setUser} />}
      {page === 'connect' && <ConnectPage />}
    </div>
  );
}
