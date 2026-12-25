import { rateLimit } from 'express-rate-limit';
import { AppError } from '../errors.js';

/** Counts per IP address unless `keyGenerator` says otherwise. */
export function limitRequests({ windowMs, limit, keyGenerator }) {
  return rateLimit({
    windowMs,
    limit,
    ...(keyGenerator && { keyGenerator }),
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res, next) => {
      const seconds = Math.max(1, Math.ceil((req.rateLimit.resetTime - Date.now()) / 1000));
      const when = seconds < 90 ? `${seconds} seconds` : `${Math.ceil(seconds / 60)} minutes`;
      next(new AppError(429, 'TOO_MANY_REQUESTS', `Too many requests. Please try again in ${when}.`, { retry_after_seconds: seconds }));
    },
  });
}
