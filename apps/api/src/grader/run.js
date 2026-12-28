import { setTimeout } from 'node:timers/promises';
import { createPool } from '../models/database.js';
import { readGraderConfig } from './provider.js';
import { gradeNext } from './grade-next.js';

const config = readGraderConfig(process.env);
const pool = createPool(config.databaseUrl);
pool.on('error', () => console.error('An idle grader database connection failed'));
let stopping = false;
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => { stopping = true; });

try {
  await pool.query('SELECT 1 FROM report_grades LIMIT 0');
  console.log('Report grader ready');
  while (!stopping) {
    try {
      const outcome = await gradeNext(pool, config);
      if (outcome === 'provider_failed') console.error('Report provider attempt failed');
      if (outcome === 'lease_lost') console.error('Report grading lease expired');
      if (outcome === 'graded') continue;
    } catch {
      console.error('Report grader database operation failed');
    }
    if (!stopping) await setTimeout(2_000);
  }
} finally {
  await pool.end();
}
