import { AppError } from '../errors.js';
import { findUserByToken } from '../services/tokens.js';

export const SESSION_COOKIE = 'twiggy_session';

export function readBearer(req) {
  const [scheme, token] = (req.get('authorization') ?? '').split(' ');
  return scheme.toLowerCase() === 'bearer' && token ? token : null;
}

/** Accepts the website's cookie or an MCP bearer token, and puts the owner on `req.user`. */
export async function requireUser(req, res, next) {
  const bearer = readBearer(req);
  const cookie = req.cookies[SESSION_COOKIE];

  let user = null;
  if (bearer) user = await findUserByToken(bearer, 'mcp');
  else if (typeof cookie === 'string') user = await findUserByToken(cookie, 'session');

  if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Please log in or send a valid token.');
  req.user = user;
  req.authKind = bearer ? 'mcp' : 'session';
  next();
}

/** An assistant holding an MCP token must not be able to edit the user's allergies or address. */
export function requireWebsiteSession(req, res, next) {
  if (req.authKind !== 'session') throw new AppError(403, 'SESSION_REQUIRED', 'Change your profile on the Twiggy website.');
  next();
}
