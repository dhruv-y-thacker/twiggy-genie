import { Router } from 'express';
import { requireUser, requireWebsiteSession } from '../middleware/auth.js';

/** Lets a logged-in user connect Claude, Cursor or another assistant to their account. */
export function tokenRoutes({ tokenService }) {
  const router = Router();
  router.use(requireUser(tokenService), requireWebsiteSession);
  // Shown once: only its hash is stored.
  router.post('/', async (req, res) => res.status(201).json({ token: await tokenService.issue(req.user._id, 'mcp') }));
  router.delete('/', async (req, res) => {
    await tokenService.revokeAll(req.user._id, 'mcp');
    res.status(204).end();
  });
  return router;
}
