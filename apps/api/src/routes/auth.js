import { isIP } from 'node:net';
import { credentials, empty, handleAuth, registration, sendError, totpCode, totpSetup } from '../controllers/auth.js';
import { takeRequest } from '../models/rate-limits.js';

const routes = new Map([
  ['POST /api/auth/sign-up/email', { path: '/api/auth/sign-up/email', schema: registration, max: 10, seconds: 3600, protected: false }],
  ['POST /api/auth/sign-in/email', { path: '/api/auth/sign-in/email', schema: credentials, max: 5, seconds: 60, protected: false }],
  ['POST /api/auth/sign-out', { path: '/api/auth/sign-out', schema: empty, max: 30, seconds: 60, protected: true }],
  ['GET /api/auth/get-session', { path: '/api/auth/get-session', max: 60, seconds: 60, protected: true }],
  ['POST /api/auth/two-factor/enable', { path: '/api/auth/two-factor/enable', schema: totpSetup, max: 5, seconds: 60, protected: true, flow: 'enroll' }],
  ['POST /api/auth/two-factor/confirm-enrollment', { path: '/api/auth/two-factor/verify-totp', schema: totpCode, max: 5, seconds: 60, protected: true, flow: 'confirm' }],
  ['POST /api/auth/two-factor/verify-totp', { path: '/api/auth/two-factor/verify-totp', schema: totpCode, max: 5, seconds: 60, protected: false, flow: 'challenge' }],
]);

/**
 * @param {ReturnType<import('../config.js').readConfig>} config
 * @param {import('pg').Pool} pool
 * @param {ReturnType<import('../models/auth.js').createAuth>} auth
 */
export function createAuthRouter(config, pool, auth) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const route = routes.get(`${req.method} ${req.url}`);
    if (!route) return sendError(res, 404, 'NOT_FOUND', 'Route not found.');

    const address = config.NODE_ENV === 'production' ? req.headers['x-real-ip'] : req.socket.remoteAddress;
    if (typeof address !== 'string' || !isIP(address)) {
      return sendError(res, 400, 'INVALID_CLIENT', 'Client address is unavailable.');
    }

    const retry = await takeRequest(pool, req.url, address, route.seconds, route.max);
    if (retry) {
      res.setHeader('Retry-After', retry);
      return sendError(res, 429, 'RATE_LIMITED', 'Too many attempts. Try again later.');
    }

    await handleAuth(req, res, auth, config, route, pool);
  };
}
