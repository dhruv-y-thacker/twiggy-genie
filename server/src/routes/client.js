import { fileURLToPath } from 'node:url';
import express, { Router } from 'express';

const DIST = fileURLToPath(new URL('../../../client/dist/', import.meta.url));

/** Serves the built website. Until `npm run build` has run, `/` gets the normal 404. */
export function serveClient() {
  const router = Router();
  // Vite puts a hash in asset names, so they can be cached for good. index.html must stay fresh.
  router.use('/assets', express.static(`${DIST}assets`, { immutable: true, maxAge: '1y', index: false }));
  router.use(express.static(DIST, { maxAge: 0 }));
  return router;
}
