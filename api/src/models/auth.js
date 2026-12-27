import { betterAuth } from 'better-auth';

/** @param {ReturnType<import('../config.js').readConfig>} config @param {import('pg').Pool} database */
export function createAuth(config, database) {
  return betterAuth({
    database,
    baseURL: config.APP_URL,
    secret: config.AUTH_SECRET,
    emailAndPassword: { enabled: true, minPasswordLength: 10, maxPasswordLength: 64 },
    rateLimit: { enabled: false },
    advanced: { useSecureCookies: config.NODE_ENV === 'production' || config.APP_URL.startsWith('https:') },
    telemetry: { enabled: false },
    logger: { disabled: true },
  });
}
