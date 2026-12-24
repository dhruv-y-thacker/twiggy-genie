import { Router } from 'express';
import { requireUser, requireWebsiteSession } from '../middleware/auth.js';
import { profileUpdateSchema } from '../schemas.js';
import { publicUser, updateProfile } from '../services/users.js';

export function profileRoutes() {
  const router = Router();
  router.use(requireUser);
  router.get('/', (req, res) => res.json({ user: publicUser(req.user) }));
  router.patch('/', requireWebsiteSession, async (req, res) => {
    const user = await updateProfile(req.user._id, profileUpdateSchema.parse(req.body));
    res.json({ user: publicUser(user) });
  });
  return router;
}
