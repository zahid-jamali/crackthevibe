import { claimReport, finishReport } from '../models/report-grades.js';
import { assessReport } from './provider.js';

/** @param {import('pg').Pool} pool @param {ReturnType<import('./provider.js').readGraderConfig>} config */
export async function gradeNext(pool, config) {
  const job = await claimReport(pool);
  if (!job) return 'idle';
  let score;
  try {
    score = await assessReport(config, job);
  } catch {
    return await finishReport(pool, job, null) ? 'provider_failed' : 'lease_lost';
  }
  return await finishReport(pool, job, score) ? 'graded' : 'lease_lost';
}
