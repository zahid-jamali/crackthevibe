import { betterAuth } from 'better-auth';
import { twoFactor } from 'better-auth/plugins/two-factor';

/**
 * @param {ReturnType<import('../config.js').readConfig>} config
 * @param {import('pg').Pool} database
 * @param {{ provisionSuperadmin?: boolean }} [options] Server-side provisioning mode.
 */
export function createAuth(config, database, { provisionSuperadmin = false } = {}) {
  return betterAuth({
    appName: 'CrackTheVibe',
    database,
    baseURL: config.APP_URL,
    trustedOrigins: config.APP_ORIGINS,
    secret: config.AUTH_SECRET,
    emailAndPassword: { enabled: true, minPasswordLength: 10, maxPasswordLength: 64, autoSignIn: !provisionSuperadmin },
    user: { additionalFields: { role: { type: 'string', input: false, defaultValue: 'user' } } },
    session: { additionalFields: { totpVerified: { type: 'boolean', input: false, defaultValue: false } } },
    plugins: [twoFactor()],
    ...(provisionSuperadmin && {
      databaseHooks: { user: { create: { before: async (user) => ({ data: { ...user, role: 'superadmin_pending' } }) } } },
    }),
    rateLimit: { enabled: false },
    advanced: { useSecureCookies: config.NODE_ENV === 'production' || config.APP_URL.startsWith('https:') },
    telemetry: { enabled: false },
    logger: { disabled: true },
  });
}
