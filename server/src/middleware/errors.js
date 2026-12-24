import { ZodError } from 'zod';
import { AppError } from '../errors.js';

export function notFound(req, res, next) {
  next(new AppError(404, 'NOT_FOUND', 'No such endpoint.'));
}

// Express recognises an error handler by its four arguments.
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error instanceof ZodError) {
    const details = error.issues.map((issue) => ({ field: issue.path.join('.'), message: issue.message }));
    return res.status(400).json({ error: { code: 'INVALID_INPUT', message: 'Some fields are not valid.', details } });
  }
  if (error instanceof AppError) {
    const { code, message, details } = error;
    return res.status(error.status).json({ error: { code, message, details } });
  }
  if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') {
    return res.status(error.status).json({ error: { code: 'INVALID_INPUT', message: 'The request body could not be read.' } });
  }

  console.error(error);
  return res.status(500).json({ error: { code: 'INTERNAL', message: 'Something went wrong on our side.' } });
}
