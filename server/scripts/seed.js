import mongoose from 'mongoose';
import { loadConfig } from '../src/config.js';
import { seedDatabase } from '../src/services/seed.js';

await mongoose.connect(loadConfig().MONGODB_URI);
try {
  const counts = await seedDatabase();
  console.log(`Seeded ${counts.restaurants} restaurants and ${counts.dishes} dishes.`);
} finally {
  await mongoose.disconnect();
}
