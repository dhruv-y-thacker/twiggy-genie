import { Router } from 'express';
import { AppError } from '../errors.js';
import { requireUser } from '../middleware/auth.js';
import { limitRequests } from '../middleware/rateLimit.js';
import { chatSchema } from '../schemas.js';
import { openStream } from './sse.js';

export function chatRoutes({ chatService, tokenService }) {
  const router = Router();
  router.use(requireUser(tokenService));

  router.get('/', async (req, res) => res.json(await chatService.history(req.user)));
  router.delete('/', async (req, res) => {
    await chatService.reset(req.user);
    res.status(204).end();
  });

  // Each message costs money. Anyone can create users, so there is a limit per address as well as per user.
  const perUser = limitRequests({ windowMs: 60_000, limit: 20, keyGenerator: (req) => String(req.user._id) });
  const perAddress = limitRequests({ windowMs: 60 * 60_000, limit: 300 });
  router.post('/', perAddress, perUser, async (req, res) => {
    const { message } = chatSchema.parse(req.body);
    const stream = openStream(res);
    try {
      await chatService.send(req.user, message, {
        emit: stream.send,
        signal: stream.signal,
        // Our own server, whatever port it runs on.
        mcpUrl: `http://127.0.0.1:${req.socket.localPort}/mcp`,
      });
    } catch (error) {
      // The headers are already sent, so an error has to travel as an event.
      if (!(error instanceof AppError)) console.error(error);
      const known = error instanceof AppError ? error : { code: 'INTERNAL', message: 'Something went wrong on our side.' };
      stream.send('error', { code: known.code, message: known.message, ...known.details });
    }
    stream.end();
  });
  return router;
}
