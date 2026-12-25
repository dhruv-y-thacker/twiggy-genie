import mongoose from 'mongoose';
import { createApp } from './app.js';
import { buildServices } from './container.js';
import { startSimulator } from './simulator.js';

export async function startServer({ MONGODB_URI, PORT, NODE_ENV, SIM_STAGE_SECONDS, ...config }) {
  await mongoose.connect(MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
  const services = buildServices({
    stageMs: SIM_STAGE_SECONDS * 1000,
    llm: {
      apiKey: config.LLM_API_KEY,
      baseUrl: config.LLM_BASE_URL,
      models: [config.LLM_MODEL, config.LLM_FALLBACK_MODEL].filter(Boolean),
      reasoningEffort: config.LLM_REASONING_EFFORT,
    },
  });
  const app = createApp({
    services,
    isReady: () => mongoose.connection.readyState === 1,
    isProduction: NODE_ENV === 'production',
  });
  return new Promise((resolve, reject) => {
    const server = app.listen(PORT, (error) => {
      if (error) return reject(error);
      console.log(`Twiggy listening on http://localhost:${server.address().port}`);
      server.on('close', startSimulator(services.orderService));
      resolve(server);
    });
  });
}
