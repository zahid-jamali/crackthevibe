import { isIP } from 'node:net';
import { z } from 'zod';
import { sendError } from '../controllers/auth.js';
import { handleProjects, pageOffset } from '../controllers/projects.js';
import { slug } from '../challenges/schema.js';
import { findKey } from '../models/api-keys.js';
import { takeRequest } from '../models/rate-limits.js';

const routes = [
  ['POST', /^\/api\/agent\/projects$/, 'submit', 'agent'],
  ['GET', /^\/api\/agent\/projects$/, 'agentCatalog', 'agent'],
  ['GET', /^\/api\/agent\/projects\/([^/]+)$/, 'status', 'agent'],
  ['PUT', /^\/api\/agent\/projects\/([^/]+)$/, 'revise', 'agent'],
  ['GET', /^\/api\/agent\/projects\/([^/]+)\/starter$/, 'starter', 'agent'],
  ['GET', /^\/api\/agent\/projects\/([^/]+)\/starter\.zip$/, 'starterZip', 'agent'],
  ['POST', /^\/api\/worker\/claim$/, 'claim', 'worker'],
  ['POST', /^\/api\/worker\/practice-claim$/, 'practiceClaim', 'worker'],
  ['POST', /^\/api\/worker\/heartbeat$/, 'heartbeat', 'worker'],
  ['POST', /^\/api\/worker\/result$/, 'result', 'worker'],
  ['POST', /^\/api\/worker\/practice-result$/, 'practiceResult', 'worker'],
  ['GET', /^\/api\/admin\/projects$/, 'queue', 'admin'],
  ['GET', /^\/api\/admin\/accounts$/, 'accounts', 'admin'],
  ['GET', /^\/api\/admin\/comments$/, 'moderateComments', 'admin'],
  ['POST', /^\/api\/admin\/comments\/([^/]+)\/hide$/, 'hideComment', 'admin'],
  ['GET', /^\/api\/admin\/projects\/([^/]+)$/, 'review', 'admin'],
  ['POST', /^\/api\/admin\/projects\/([^/]+)\/decision$/, 'decision', 'admin'],
  ['POST', /^\/api\/admin\/projects\/([^/]+)\/retry-validation$/, 'retryValidation', 'admin'],
  ['GET', /^\/api\/admin\/projects\/([^/]+)\/report-grades$/, 'reportGrades', 'admin'],
  ['POST', /^\/api\/admin\/report-grades\/([^/]+)\/override$/, 'reportOverride', 'admin'],
  ['GET', /^\/api\/projects$/, 'catalog', 'public'],
  ['GET', /^\/api\/projects\/([^/]+)\/workspace$/, 'workspace', 'user'],
  ['GET', /^\/api\/projects\/([^/]+)\/starter\.zip$/, 'starterZip', 'user'],
  ['GET', /^\/api\/projects\/([^/]+)\/comments$/, 'comments', 'user'],
  ['POST', /^\/api\/projects\/([^/]+)\/comments$/, 'addComment', 'user'],
  ['POST', /^\/api\/previews\/([^/]+)$/, 'createPreview', 'user'],
  ['POST', /^\/api\/submissions$/, 'submitSolution', 'user'],
  ['POST', /^\/api\/practice-runs\/([^/]+)$/, 'createPractice', 'user'],
  ['GET', /^\/api\/practice-runs\/([^/]+)$/, 'readPractice', 'user'],
  ['GET', /^\/api\/submissions\/([^/]+)$/, 'submissionResult', 'user'],
  ['GET', /^\/api\/leaderboard$/, 'leaderboard', 'public'],
];
const uuid = z.uuid();
const queueStatus = z.enum(['validating', 'pending_review', 'published', 'rejected', 'invalid']);

async function limit(pool, res, key, address, seconds, max, byKey) {
  const retry = await takeRequest(pool, key, address, seconds, max, byKey);
  if (!retry) return false;
  res.setHeader('Retry-After', retry);
  sendError(res, 429, 'RATE_LIMITED', 'Too many requests. Try again later.');
  return true;
}

/** @param {ReturnType<import('../config.js').readConfig>} config @param {import('pg').Pool} pool @param {ReturnType<import('../models/auth.js').createAuth>} auth */
export function createProjectRouter(config, pool, auth) {
  return async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const [path, query] = req.url.split(/\?(.*)/s);
    const route = routes.find(([method, pattern]) => method === req.method && pattern.test(path));
    if (!route) return sendError(res, 404, 'NOT_FOUND', 'Route not found.');
    const [, pattern, action, caller] = route;
    const address = config.NODE_ENV === 'production' ? req.headers['x-real-ip'] : req.socket.remoteAddress;
    if (typeof address !== 'string' || !isIP(address)) return sendError(res, 400, 'INVALID_CLIENT', 'Client address is unavailable.');
    if (await limit(pool, res, `projects-ip:${caller}`, address, 60, caller === 'worker' ? 1200 : 120)) return;

    let actor;
    if (caller === 'agent' || caller === 'worker') {
      actor = await findKey(pool, caller, req.headers.authorization);
      if (!actor) {
        if (await limit(pool, res, 'bad-api-key', address, 600, 20)) return;
        return sendError(res, 401, 'KEY_REQUIRED', 'A valid API key is required.');
      }
      if (await limit(pool, res, caller, actor, caller === 'agent' ? 3600 : 60, caller === 'agent' ? 30 : 600, true)) return;
    }
    if (caller === 'admin' || caller === 'user') {
      const headers = new Headers();
      if (req.headers.cookie) headers.set('cookie', req.headers.cookie);
      const session = await auth.api.getSession({ headers });
      if (!session) return sendError(res, 401, 'SIGN_IN_REQUIRED', 'Sign in to continue.');
      if ((caller === 'admin' && session.user.role !== 'superadmin')
        || (session.user.role === 'superadmin' && !session.session.totpVerified)) {
        return sendError(res, 403, 'SUPERADMIN_REQUIRED', 'A verified superadmin session is required.');
      }
      if (req.method === 'POST' && !config.APP_ORIGINS.includes(req.headers.origin)) {
        return sendError(res, 403, 'ORIGIN_DENIED', 'Request origin is not allowed.');
      }
      actor = session.user.id;
      if (action === 'submitSolution' && await limit(pool, res, 'solution-user', actor, 600, 10, true)) return;
      if (action === 'createPractice' && await limit(pool, res, 'practice-user', actor, 60, 6, true)) return;
      if (action === 'retryValidation' && await limit(pool, res, 'validation-retry-admin', actor, 600, 5, true)) return;
      if (action === 'addComment' && await limit(pool, res, 'comment-user', actor, 60, 6, true)) return;
      if (action === 'createPreview' && await limit(pool, res, 'preview-user', actor, 60, 6, true)) return;
    }
    if (action === 'catalog' && req.headers.cookie) {
      const session = await auth.api.getSession({ headers: new Headers({ cookie: req.headers.cookie }) });
      if (session && (session.user.role !== 'superadmin' || session.session.totpVerified)) actor = session.user.id;
    }

    let offset;
    let status;
    const candidate = pattern.exec(path)[1];
    const identifier = ['submissionResult', 'reportOverride', 'hideComment'].includes(action) ? uuid : slug;
    if (candidate && !identifier.safeParse(candidate).success) {
      return sendError(res, 400, 'INVALID_INPUT', 'Enter a valid project path.');
    }
    if (['catalog', 'agentCatalog', 'queue', 'accounts', 'leaderboard', 'reportGrades', 'comments', 'moderateComments'].includes(action)) {
      const params = new URLSearchParams(query);
      const parsed = pageOffset.safeParse(params.get('offset') ?? '0');
      const filter = queueStatus.optional().safeParse(action === 'queue' ? params.get('status') ?? undefined : undefined);
      const keys = [...params.keys()];
      if (!parsed.success || !filter.success || new Set(keys).size !== keys.length
        || keys.some((key) => key !== 'offset' && !(key === 'status' && action === 'queue'))) {
        return sendError(res, 400, 'INVALID_PAGE', 'Enter a valid page offset.');
      }
      offset = parsed.data;
      status = filter.data;
    } else if (query !== undefined) {
      return sendError(res, 400, 'INVALID_INPUT', 'Enter a valid project path.');
    }
    await handleProjects(action, { req, res, pool, actor, value: candidate ?? offset, offset, status, config });
  };
}
