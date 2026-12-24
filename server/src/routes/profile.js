import { Router } from 'express';
import { requireUser, requireWebsiteSession } from '../middleware/auth.js';
import { profileUpdateSchema } from '../schemas.js';
import { publicUser } from '../services/userService.js';

export function profileRoutes({ userService, tokenService }) {
  const router = Router();
  router.use(requireUser(tokenService));
  router.get('/', (req, res) => res.json({ user: publicUser(req.user) }));
  router.patch('/', requireWebsiteSession, async (req, res) => {
    const user = await userService.updateProfile(req.user._id, profileUpdateSchema.parse(req.body));
    res.json({ user: publicUser(user) });
  });
  return router;
}
