import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { seedDatabase } from '../src/services/seed.js';

/** Starts the real app on a throwaway database. */
export async function startTestApp({ seed = false } = {}) {
  const mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri('test'));
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  if (seed) await seedDatabase();
  const server = await new Promise((resolve) => {
    const s = createApp().listen(0, () => resolve(s));
  });
  const base = `http://localhost:${server.address().port}`;

  async function request(method, path, { body, token, cookie } = {}) {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (token) headers.authorization = `Bearer ${token}`;
    if (cookie) headers.cookie = cookie;
    const res = await fetch(base + path, {
      method,
      headers,
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    const text = await res.text();
    const setCookie = res.headers.get('set-cookie');
    return { status: res.status, body: text ? JSON.parse(text) : null, setCookie, cookie: setCookie?.split(';')[0] };
  }

  async function stop() {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    await mongoose.disconnect();
    await mongo.stop();
  }

  return { request, stop };
}
