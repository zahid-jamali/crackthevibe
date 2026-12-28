import { createInterface } from 'node:readline/promises';
import { Writable } from 'node:stream';
import { readConfig } from '../src/config.js';
import { registration } from '../src/controllers/auth.js';
import { createPool } from '../src/models/database.js';
import { provisionSuperadmin } from '../src/models/superadmin.js';

async function readAccount() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('An interactive terminal is required');
  let muted = false;
  const output = new Writable({ write(chunk, encoding, done) {
    if (!muted) process.stdout.write(chunk, encoding);
    done();
  } });
  const prompt = createInterface({ input: process.stdin, output, terminal: true });
  try {
    const email = await prompt.question('Superadmin email: ');
    const name = await prompt.question('Name: ');
    process.stdout.write('Password (hidden): ');
    muted = true;
    const password = await prompt.question('');
    process.stdout.write('\nConfirm password (hidden): ');
    const confirmation = await prompt.question('');
    process.stdout.write('\n');
    if (password !== confirmation) throw new Error('Passwords did not match');
    const account = registration.safeParse({ name, email, password });
    if (!account.success) throw new Error('Enter a name, valid email, and a password of 10 to 64 characters');
    return account.data;
  } finally {
    prompt.close();
  }
}

let pool;
try {
  const config = readConfig(process.env);
  const account = await readAccount();
  pool = createPool(config.DATABASE_URL);
  try {
    await provisionSuperadmin(config, pool, account);
  } catch {
    throw new Error('Could not create the account. Check the migration and use an email that has no CrackTheVibe account');
  }
  console.log('Account created. Sign in to the app to enroll an authenticator.');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await pool?.end();
}
