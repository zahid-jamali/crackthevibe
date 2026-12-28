import { createAuth } from './auth.js';

/**
 * Completes enrollment or records TOTP proof for an authenticated sign-in.
 * @param {import('pg').Pool} pool
 * @param {string} userId Authenticated account ID.
 * @param {string|null} token New Better Auth session token, or null during enrollment.
 */
export async function completeSuperadminTotp(pool, userId, token) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [user] } = await client.query(`
      SELECT role FROM "user" WHERE id = $1 AND "twoFactorEnabled"
        AND EXISTS (SELECT 1 FROM "twoFactor" WHERE "userId" = $1 AND verified)
      FOR UPDATE
    `, [userId]);
    if (!user || !['superadmin_pending', 'superadmin'].includes(user.role)) {
      throw new Error('Superadmin enrollment is unavailable');
    }

    if (token !== null) {
      const result = await client.query(`
        UPDATE session SET "totpVerified" = true WHERE "userId" = $1 AND token = $2
      `, [userId, token]);
      if (!result.rowCount) throw new Error('Two-factor session is unavailable');
    }

    if (user.role === 'superadmin_pending') {
      await client.query('UPDATE "user" SET role = \'superadmin\' WHERE id = $1', [userId]);
      await client.query('DELETE FROM session WHERE "userId" = $1 AND token IS DISTINCT FROM $2', [userId, token]);
    }

    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * @param {ReturnType<import('../config.js').readConfig>} config
 * @param {import('pg').Pool} pool
 * @param {{ name: string, email: string, password: string }} account Validated credentials.
 */
export async function provisionSuperadmin(config, pool, account) {
  const auth = createAuth(config, pool, { provisionSuperadmin: true });
  const { user } = await auth.api.signUpEmail({ body: account });
  if (user.role !== 'superadmin_pending') throw new Error('A new account email is required');
  return user.id;
}
