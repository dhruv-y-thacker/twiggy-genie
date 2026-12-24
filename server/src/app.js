import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { errorHandler, notFound } from './middleware/errors.js';
import { authRoutes } from './routes/auth.js';
import { evalRoutes } from './routes/eval.js';
import { profileRoutes } from './routes/profile.js';
import { restaurantRoutes } from './routes/restaurants.js';

export function createApp({ isProduction = false } = {}) {
  const app = express();
  app.set('trust proxy', 1); // Render puts one proxy in front of us; needed for real client IPs
  app.use(helmet());
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/health', (req, res) => {
    const connected = mongoose.connection.readyState === 1;
    res.status(connected ? 200 : 503).json({ ok: connected });
  });

  app.use('/api/auth', authRoutes({ isProduction }));
  app.use('/api/eval', evalRoutes());
  app.use('/api/profile', profileRoutes());
  app.use('/api/restaurants', restaurantRoutes());

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
