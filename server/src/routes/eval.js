import { Router } from 'express';
import { limitRequests } from '../middleware/rateLimit.js';
import { evalTokenSchema } from '../schemas.js';

/** Required by the contest: every call makes a new user and returns its MCP bearer token. */
export function evalRoutes({ userService, tokenService }) {
  const router = Router();
  router.post('/token', limitRequests({ windowMs: 60 * 1000, limit: 120 }), async (req, res) => {
    const user = await userService.createEvalUser(evalTokenSchema.parse(req.body));
    res.json({ token: await tokenService.issue(user._id, 'mcp') });
  });
  return router;
}
