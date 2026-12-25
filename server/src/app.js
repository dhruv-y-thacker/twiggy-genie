import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { errorHandler, notFound } from './middleware/errors.js';
import { mcpRoutes } from './mcp/route.js';
import { authRoutes } from './routes/auth.js';
import { serveClient } from './routes/client.js';
import { cartRoutes } from './routes/cart.js';
import { chatRoutes } from './routes/chat.js';
import { evalRoutes } from './routes/eval.js';
import { orderRoutes } from './routes/orders.js';
import { profileRoutes } from './routes/profile.js';
import { restaurantRoutes } from './routes/restaurants.js';
import { tokenRoutes } from './routes/tokens.js';

export function createApp({ services, isReady, isProduction = false }) {
  const app = express();
  app.set('trust proxy', 1); // Render puts one proxy in front of us; needed for real client IPs
  // Upgrading to https would break the site on plain http://localhost.
  app.use(helmet({ contentSecurityPolicy: { directives: isProduction ? {} : { upgradeInsecureRequests: null } } }));
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());

  app.get('/health', (req, res) => {
    const ok = isReady();
    res.status(ok ? 200 : 503).json({ ok });
  });

  app.use('/api/auth', authRoutes({ ...services, isProduction }));
  app.use('/api/eval', evalRoutes(services));
  app.use('/api/profile', profileRoutes(services));
  app.use('/api/tokens', tokenRoutes(services));
  app.use('/api/restaurants', restaurantRoutes(services));
  app.use('/api/cart', cartRoutes(services));
  app.use('/api/orders', orderRoutes(services));
  app.use('/api/chat', chatRoutes(services));
  app.use('/mcp', mcpRoutes(services));
  app.use(serveClient());

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
