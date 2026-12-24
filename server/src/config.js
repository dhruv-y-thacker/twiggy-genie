import { z } from 'zod';

const schema = z.object({
  MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//, 'must be a MongoDB connection string'),
  PORT: z.coerce.number().int().positive().default(4000),
  SIM_STAGE_SECONDS: z.coerce.number().positive().default(30),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
});

/** Reads and checks the environment once, so a bad setup fails at startup and not mid-request. */
export function loadConfig(env = process.env) {
  const result = schema.safeParse(env);
  if (!result.success) {
    // Names only: values may be secrets.
    const problems = result.error.issues.map((issue) => `  ${issue.path.join('.')}: ${issue.message}`);
    throw new Error(`Invalid environment. Copy .env.example to .env and fix:\n${problems.join('\n')}`);
  }
  return result.data;
}
