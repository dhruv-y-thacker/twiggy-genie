// Runs the full app on a temporary in-memory database. Needs no Atlas account; data is lost on exit.
import { MongoMemoryServer } from 'mongodb-memory-server';
import { loadConfig } from '../src/config.js';
import { startServer } from '../src/server.js';
import { seedDatabase } from '../src/services/seed.js';

const mongo = await MongoMemoryServer.create();
await startServer(loadConfig({ ...process.env, MONGODB_URI: mongo.getUri('twiggy') }));
const counts = await seedDatabase();
console.log(`In-memory database ready: ${counts.restaurants} restaurants, ${counts.dishes} dishes`);
