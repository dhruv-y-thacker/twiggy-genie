import { Router } from 'express';
import { SESSION_COOKIE } from '../middleware/auth.js';
import { limitRequests } from '../middleware/rateLimit.js';
import { loginSchema, signupSchema } from '../schemas.js';
import { TOKEN_LIFE_MS } from '../services/tokenService.js';
import { publicUser } from '../services/userService.js';

export function authRoutes({ userService, tokenService, isProduction }) {
  const router = Router();
  // httpOnly keeps scripts from reading the cookie; sameSite keeps other sites from using it.
  const cookieOptions = { httpOnly: true, sameSite: 'lax', secure: isProduction, path: '/' };
  const slowDown = limitRequests({ windowMs: 15 * 60 * 1000, limit: 30 });

  async function startSession(res, user) {
    const token = await tokenService.issue(user._id, 'session');
    res.cookie(SESSION_COOKIE, token, { ...cookieOptions, maxAge: TOKEN_LIFE_MS.session });
  }

  router.post('/signup', slowDown, async (req, res) => {
    const user = await userService.signUp(signupSchema.parse(req.body));
    await startSession(res, user);
    res.status(201).json({ user: publicUser(user) });
  });

  router.post('/login', slowDown, async (req, res) => {
    const user = await userService.verifyLogin(loginSchema.parse(req.body));
    await startSession(res, user);
    res.json({ user: publicUser(user) });
  });

  router.post('/logout', async (req, res) => {
    const token = req.cookies[SESSION_COOKIE];
    if (typeof token === 'string') await tokenService.revoke(token);
    res.clearCookie(SESSION_COOKIE, cookieOptions);
    res.status(204).end();
  });

  return router;
}
