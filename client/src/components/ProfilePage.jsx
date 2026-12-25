import { useState } from 'react';
import { api } from '../api.js';
import { ProfileFields, toRequest } from './ProfileFields.jsx';

export function ProfilePage({ user, onSaved }) {
  const { name, diet, allergens, budget, address } = user;
  const [profile, setProfile] = useState({ name, diet, allergens, budget, address: { text: address.text, city: address.city } });
  const [status, setStatus] = useState({});

  async function save(event) {
    event.preventDefault();
    setStatus({ busy: true });
    try {
      onSaved((await api.patch('/api/profile', toRequest(profile))).user);
      setStatus({ saved: true });
    } catch (problem) {
      setStatus({ error: problem.message });
    }
  }

  return (
    <main className="page">
      <h1>Your profile</h1>
      <form className="card form" onSubmit={save}>
        <ProfileFields value={profile} onChange={(next) => { setProfile(next); setStatus({}); }} />
        {status.error && <p className="error" role="alert">{status.error}</p>}
        <button className="button" disabled={status.busy}>Save profile</button>
        <p className="hint" role="status">{status.saved ? 'Saved. Genie uses this from your next message.' : ''}</p>
      </form>
    </main>
  );
}
