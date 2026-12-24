import mongoose from 'mongoose';
import { loadConfig } from './config.js';
import { startServer } from './server.js';

try {
  const server = await startServer(loadConfig());
  // Render sends SIGTERM on every deploy: finish open requests, then exit.
  process.on('SIGTERM', () => server.close(() => mongoose.disconnect()));
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
