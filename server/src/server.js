import mongoose from 'mongoose';
import { createApp } from './app.js';

export async function startServer(config) {
  await mongoose.connect(config.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
  const app = createApp({ isProduction: config.NODE_ENV === 'production' });
  return new Promise((resolve, reject) => {
    const server = app.listen(config.PORT, (error) => {
      if (error) return reject(error);
      console.log(`Twiggy listening on http://localhost:${config.PORT}`);
      resolve(server);
    });
  });
}
