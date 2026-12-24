import { Router } from 'express';
import { limitRequests } from '../middleware/rateLimit.js';
import { evalTokenSchema } from '../schemas.js';
import { issueToken } from '../services/tokens.js';
import { createEvalUser } from '../services/users.js';

/** Required by the contest: every call makes a new user and returns its MCP bearer token. */
export function evalRoutes() {
  const router = Router();
  router.post('/token', limitRequests({ windowMs: 60 * 1000, limit: 120 }), async (req, res) => {
    const user = await createEvalUser(evalTokenSchema.parse(req.body));
    res.json({ token: await issueToken(user._id, 'mcp') });
  });
  return router;
}
