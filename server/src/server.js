import mongoose from 'mongoose';
import { createApp } from './app.js';
import { buildServices } from './container.js';

export async function startServer({ MONGODB_URI, PORT, NODE_ENV }) {
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
  const app = createApp({
    services: buildServices(),
    isReady: () => mongoose.connection.readyState === 1,
    isProduction: NODE_ENV === 'production',
  });
  return new Promise((resolve, reject) => {
    const server = app.listen(PORT, (error) => {
      if (error) return reject(error);
      console.log(`Twiggy listening on http://localhost:${server.address().port}`);
      resolve(server);
    });
  });
}
