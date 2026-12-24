import { Router } from 'express';
import { SESSION_COOKIE } from '../middleware/auth.js';
import { limitRequests } from '../middleware/rateLimit.js';
import { loginSchema, signupSchema } from '../schemas.js';
import { issueToken, revokeToken, TOKEN_LIFE_MS } from '../services/tokens.js';
import { createUser, publicUser, verifyLogin } from '../services/users.js';

export function authRoutes({ isProduction }) {
  const router = Router();
  // httpOnly keeps scripts from reading the cookie; sameSite keeps other sites from using it.
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: isProduction, path: '/' };
  const slowDown = limitRequests({ windowMs: 15 * 60 * 1000, limit: 30 });

  async function startSession(res, user) {
    const token = await issueToken(user._id, 'session');
    res.cookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: TOKEN_LIFE_MS.session });
  }

  router.post('/signup', slowDown, async (req, res) => {
    const user = await createUser(signupSchema.parse(req.body));
    await startSession(res, user);
    res.status(201).json({ user: publicUser(user) });
  });

  router.post('/login', slowDown, async (req, res) => {
    const user = await verifyLogin(loginSchema.parse(req.body));
    await startSession(res, user);
    res.json({ user: publicUser(user) });
  });

  router.post('/logout', async (req, res) => {
    const token = req.cookies[SESSION_COOKIE];
    if (typeof token === 'string') await revokeToken(token);
    res.clearCookie(SESSION_COOKIE, cookieOptions);
    res.status(204).end();
  });

  return router;
}
