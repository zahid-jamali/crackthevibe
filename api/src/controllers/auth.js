import { z } from 'zod';

const maxBodyBytes = 4096;
const email = z.email().max(254).transform((value) => value.toLowerCase());
const password = z.string().min(10).max(64);

export const credentials = z.strictObject({ email, password });
export const registration = credentials.extend({ name: z.string().trim().min(1).max(80) });
export const empty = z.strictObject({});

/** @param {import('node:http').ServerResponse} res @param {number} status @param {object} body */
export function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(body));
}

/** @param {import('node:http').ServerResponse} res @param {number} status @param {string} code @param {string} message */
export function sendError(res, status, code, message) {
  sendJson(res, status, { error: { code, message } });
}

async function readInput(req, schema) {
  const type = req.headers['content-type']?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') return { status: 415 };
  if (Number(req.headers['content-length']) > maxBodyBytes) return { status: 413 };

  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > maxBodyBytes) return { status: 413 };
    chunks.push(chunk);
  }

  try {
    const parsed = schema.safeParse(JSON.parse(Buffer.concat(chunks).toString('utf8')));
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
 * @param {string} origin Configured app origin.
 * @param {{ path: string, schema?: z.ZodType, protected: boolean }} route
 */
export async function handleAuth(req, res, auth, origin, route) {
  const headers = new Headers();
  if (req.headers.cookie) headers.set('cookie', req.headers.cookie);

  if (route.schema) {
    if (req.headers.origin !== origin) return sendError(res, 403, 'ORIGIN_DENIED', 'Request origin is not allowed.');
    headers.set('origin', origin);
    headers.set('content-type', 'application/json');
  }

  if (route.protected && route.schema && !(await auth.api.getSession({ headers }))) {
    return sendError(res, 401, 'SIGN_IN_REQUIRED', 'Sign in to continue.');
  }

  const input = route.schema ? await readInput(req, route.schema) : {};
  if (input.status) {
    if (input.status !== 400) res.setHeader('Connection', 'close');
    return sendError(res, input.status, 'INVALID_INPUT', 'Send valid account details as JSON.');
  }

  const response = await auth.handler(new Request(new URL(route.path, origin), {
    method: req.method,
    headers,
    body: input.body,
  }));

  const cookies = response.headers.getSetCookie();
  if (cookies.length) res.setHeader('Set-Cookie', cookies);
  if (response.status >= 500) throw new Error('Auth provider request failed');
  if (!response.ok) return sendError(res, response.status, 'AUTH_FAILED', 'Check your account details and try again.');

  const result = await response.json();
  if (route.protected && !route.schema && !result?.user) {
    return sendError(res, 401, 'SIGN_IN_REQUIRED', 'Sign in to continue.');
  }
  const user = result?.user;
  sendJson(res, route.path.endsWith('/sign-up/email') ? 201 : 200,
    user ? { user: { name: user.name, email: user.email } } : { success: true });
}
