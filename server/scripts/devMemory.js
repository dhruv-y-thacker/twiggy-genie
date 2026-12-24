// Runs the full app on a temporary in-memory database. Needs no Atlas account; data is lost on exit.
import { MongoMemoryServer } from 'mongodb-memory-server';
import { startServer } from '../src/server.js';
import { seedDatabase } from '../src/services/seed.js';

const mongo = await MongoMemoryServer.create();
await startServer({ MONGODB_URI: mongo.getUri('twiggy'), PORT: Number(process.env.PORT ?? 4000), NODE_ENV: 'development' });
const counts = await seedDatabase();
console.log(`In-memory database ready: ${counts.restaurants} restaurants, ${counts.dishes} dishes`);
