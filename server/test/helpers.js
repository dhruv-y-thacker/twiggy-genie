import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { seedDatabase } from '../src/services/seed.js';
import { startServer } from '../src/server.js';

/** Starts the real app on a throwaway database. */
export async function startTestApp({ seed = false, stageSeconds = 30 } = {}) {
  const mongo = await MongoMemoryServer.create();
  const server = await startServer({ MONGODB_URI: mongo.getUri('test'), PORT: 0, NODE_ENV: 'test', SIM_STAGE_SECONDS: stageSeconds });
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  if (seed) await seedDatabase();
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

  return { base, request, stop };
}
