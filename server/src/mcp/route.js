import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { Router } from 'express';
import { AppError } from '../errors.js';
import { requireBearer } from '../middleware/auth.js';
import { limitRequests } from '../middleware/rateLimit.js';
import { createMcpServer } from './server.js';
import { buildTools } from './tools.js';

export function mcpRoutes(services) {
  const router = Router();
  const tools = buildTools(services);

  // Browser-based clients may connect from any site. That is safe because only a bearer token
  // is accepted here, and browsers never attach one by themselves.
  router.use((req, res, next) => {
    res.set({
      'Access-Control-Allow-Origin': '*',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept, Mcp-Protocol-Version, Mcp-Session-Id',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Expose-Headers': 'WWW-Authenticate',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    });
    if (req.method === 'OPTIONS') return res.status(204).end();
    return next();
  });

  // Counted per user, not per IP: everyone on a hosted assistant shares that assistant's address.
  router.use(
    requireBearer(services.tokenService),
    limitRequests({ windowMs: 60 * 1000, limit: 300, keyGenerator: (req) => String(req.user._id) }),
  );

  // Stateless: every request stands alone, so restarts and extra servers do not break clients.
  router.post('/', async (req, res) => {
    const server = createMcpServer({ tools, user: req.user });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on('close', () => server.close());
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  });

  // GET would open a server push stream and DELETE would end a session. We have neither.
  router.all('/', (req, res) => {
    res.set('Allow', 'POST');
    throw new AppError(405, 'METHOD_NOT_ALLOWED', 'Use POST.');
  });

  return router;
}
