import { z } from 'zod';
import { completeSuperadminTotp } from '../models/superadmin.js';

const maxBodyBytes = 4096;
const email = z.email().max(254).transform((value) => value.toLowerCase());
const password = z.string().min(10).max(64);

export const credentials = z.strictObject({ email, password });
export const registration = credentials.extend({ name: z.string().trim().min(1).max(80) });
export const empty = z.strictObject({});
export const totpSetup = z.strictObject({ password });
export const totpCode = z.strictObject({ code: z.string().regex(/^\d{6}$/) });

function accountView(user) {
  return {
    name: user.name,
    email: user.email,
    ...(user.role === 'superadmin_pending' && { needsTotpSetup: true }),
    ...(user.role === 'superadmin' && { role: 'superadmin' }),
  };
}

/** @param {import('node:http').ServerResponse} res @param {number} status @param {object} body */
export function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

/** @param {import('node:http').ServerResponse} res @param {number} status @param {string} code @param {string} message */
export function sendError(res, status, code, message) {
  sendJson(res, status, { error: { code, message } });
}

/** @param {import('node:http').IncomingMessage} req */
export function contentType(req) {
  return req.headers['content-type']?.split(';')[0].trim().toLowerCase();
}

/** @param {import('node:http').IncomingMessage} req @param {string} type @param {number} limit */
export async function readBody(req, type, limit) {
  const matches = contentType(req) === type;
  if (!matches || Number(req.headers['content-length']) > limit) {
    req.resume();
    return { status: matches ? 413 : 415 };
  }

  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) {
      req.resume();
      return { status: 413 };
    }
    chunks.push(chunk);
  }

  return { bytes: Buffer.concat(chunks, size) };
}

/** @param {import('node:http').IncomingMessage} req @param {z.ZodType} schema @param {number} [limit] */
export async function readInput(req, schema, limit = maxBodyBytes) {
  const input = await readBody(req, 'application/json', limit);
  if (input.status) return input;
  try {
    const parsed = schema.safeParse(JSON.parse(input.bytes.toString('utf8')));
    return parsed.success ? { body: JSON.stringify(parsed.data) } : { status: 400 };
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
    return { status: 400 };
  }
}

/**
 * @param {import('node:http').IncomingMessage} req
 * @param {import('node:http').ServerResponse} res
 * @param {ReturnType<import('../models/auth.js').createAuth>} auth
 * @param {ReturnType<import('../config.js').readConfig>} config
 * @param {{ path: string, schema?: z.ZodType, protected: boolean, flow?: 'enroll'|'confirm'|'challenge' }} route
 * @param {import('pg').Pool} pool
 */
export async function handleAuth(req, res, auth, config, route, pool) {
  const headers = new Headers();
  if (req.headers.cookie) headers.set('cookie', req.headers.cookie);

  if (route.schema) {
    if (!config.APP_ORIGINS.includes(req.headers.origin)) {
      return sendError(res, 403, 'ORIGIN_DENIED', 'Open the app at its configured address and try again.');
    }
    headers.set('origin', req.headers.origin);
    headers.set('content-type', 'application/json');
  }

  const active = (route.protected && route.schema) || route.flow === 'challenge'
    ? await auth.api.getSession({ headers }) : null;
  if (route.protected && route.schema && !active) {
    return sendError(res, 401, 'SIGN_IN_REQUIRED', 'Sign in to continue.');
  }
  if ((route.flow === 'enroll' || route.flow === 'confirm') && active.user.role !== 'superadmin_pending') {
    return sendError(res, 403, 'ENROLLMENT_DENIED', 'This account cannot enroll a superadmin authenticator.');
  }
  if (route.flow === 'challenge' && active) {
    return sendError(res, 403, 'CHALLENGE_DENIED', 'Sign out before starting a new sign-in.');
  }

  const input = route.schema ? await readInput(req, route.schema) : {};
  if (input.status) {
    if (input.status !== 400) res.setHeader('Connection', 'close');
    return sendError(res, input.status, 'INVALID_INPUT', 'Send valid account details as JSON.');
  }

  const response = await auth.handler(new Request(new URL(route.path, config.APP_URL), {
    method: req.method,
    headers,
    body: input.body,
  }));

  const cookies = response.headers.getSetCookie();
  if (response.status >= 500) throw new Error('Auth provider request failed');
  if (!response.ok) {
    if (cookies.length) res.setHeader('Set-Cookie', cookies);
    const message = route.flow === 'challenge' || route.flow === 'confirm'
      ? 'Check the authenticator code and try again. If your sign-in expired, start again.'
      : 'Check your account details and try again.';
    return sendError(res, response.status, 'AUTH_FAILED', message);
  }

  const result = await response.json();
  const user = result?.user;
  if (route.protected && !route.schema && (!user || (user.role === 'superadmin' && !result.session?.totpVerified))) {
    return sendError(res, 401, 'SIGN_IN_REQUIRED', 'Sign in to continue.');
  }

  if (route.flow === 'confirm') {
    await completeSuperadminTotp(pool, active.user.id, null);
    return sendJson(res, 200, { signInRequired: true });
  }
  if (route.flow === 'challenge') {
    if (!user || typeof result.token !== 'string') throw new Error('Missing authenticated TOTP session');
    await completeSuperadminTotp(pool, user.id, result.token);
    user.role = 'superadmin';
  }

  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  if (route.flow === 'enroll') return sendJson(res, 200, { totpURI: result.totpURI });
  if (result?.twoFactorRedirect) return sendJson(res, 200, { twoFactorRequired: true });
  if (route.path.endsWith('/sign-in/email') && user?.role === 'superadmin') {
    res.removeHeader('Set-Cookie');
    return sendError(res, 401, 'TOTP_REQUIRED', 'Start a new sign-in with your authenticator.');
  }

  sendJson(res, route.path.endsWith('/sign-up/email') ? 201 : 200, user ? { user: accountView(user) } : { success: true });
}
