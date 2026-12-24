import { AppError } from '../errors.js';

export const SESSION_COOKIE = 'twiggy_session';

function readBearer(req) {
  const [scheme, token] = (req.get('authorization') ?? '').trim().split(/\s+/);
  return scheme.toLowerCase() === 'bearer' && token ? token : null;
}

/** Accepts the website's cookie or an MCP bearer token, and puts the owner on `req.user`. */
export function requireUser(tokenService) {
  return async (req, res, next) => {
    const bearer = readBearer(req);
    const cookie = req.cookies[SESSION_COOKIE];

    let user = null;
    if (bearer) user = await tokenService.findOwner(bearer, 'mcp');
    else if (typeof cookie === 'string') user = await tokenService.findOwner(cookie, 'session');

    if (!user) throw new AppError(401, 'UNAUTHENTICATED', 'Please log in or send a valid token.');
    req.user = user;
    req.authKind = bearer ? 'mcp' : 'session';
    next();
  };
}

/** An assistant holding an MCP token must not be able to edit the user's allergies or address. */
export function requireWebsiteSession(req, res, next) {
  if (req.authKind !== 'session') throw new AppError(403, 'SESSION_REQUIRED', 'Change your profile on the Twiggy website.');
  next();
}
