import { rateLimit } from 'express-rate-limit';
import { AppError } from '../errors.js';

export function limitRequests({ windowMs, limit }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res, next) => next(new AppError(429, 'TOO_MANY_REQUESTS', 'Too many requests. Please try again later.')),
  });
}
