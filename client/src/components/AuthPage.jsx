import { useState } from 'react';
import { api } from '../api.js';
import { emptyProfile, ProfileFields, toRequest } from './ProfileFields.jsx';

export function AuthPage({ onLogin }) {
  const [isNew, setIsNew] = useState(false);
  const [login, setLogin] = useState({ email: '', password: '' });
  const [profile, setProfile] = useState(emptyProfile);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { user } = isNew
        ? await api.post('/api/auth/signup', { ...login, ...toRequest(profile) })
        : await api.post('/api/auth/login', login);
      onLogin(user);
    } catch (problem) {
      setError(problem.message);
      setBusy(false);
    }
  }
  const set = (field) => (event) => setLogin({ ...login, [field]: event.target.value });

  return (
    <main className="auth">
      <section className="auth-pitch">
        <img src="/icon.svg" alt="" width="52" height="52" />
        <h1>Say what you feel like eating.</h1>
        <p>Genie finds it, checks it against your diet and allergies, and orders only after you say yes.</p>
      </section>
      <form className="card form" onSubmit={submit}>
        <h2>{isNew ? 'Create your account' : 'Log in to Twiggy'}</h2>
        <label>Email<input type="email" required autoComplete="email" value={login.email} onChange={set('email')} /></label>
        <label>
          Password
          <input type="password" required minLength={isNew ? 8 : 1} autoComplete={isNew ? 'new-password' : 'current-password'} value={login.password} onChange={set('password')} />
        </label>
        {isNew && <ProfileFields value={profile} onChange={setProfile} />}
        {error && <p className="error" role="alert">{error}</p>}
        <button className="button" disabled={busy}>{busy ? 'One moment…' : isNew ? 'Create account' : 'Log in'}</button>
        <button type="button" className="link" onClick={() => { setIsNew(!isNew); setError(''); }}>
          {isNew ? 'I already have an account' : 'New here? Create an account'}
        </button>
      </form>
    </main>
  );
}
