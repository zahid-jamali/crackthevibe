import { z } from 'zod';

const assessment = z.strictObject({
  matched_issue_ids: z.array(z.string().max(80)).max(100),
  valid_suggestions: z.number().int().min(0).max(2),
  clarity: z.number().int().min(0).max(10),
});
const weights = { high: 3, medium: 2, low: 1 };

/** @param {Array<{id: string, severity: keyof typeof weights}>} issues @param {unknown} raw */
export function scoreReport(issues, raw) {
  const result = assessment.parse(raw);
  const matches = new Set(result.matched_issue_ids);
  const total = issues.reduce((sum, issue) => sum + weights[issue.severity], 0);
  const matched = issues.reduce((sum, issue) => sum + (matches.has(issue.id) ? weights[issue.severity] : 0), 0);
  if (!Number.isFinite(matched) || !Number.isFinite(total) || !total) throw new Error('Invalid report rubric');
  return Math.round(70 * matched / total + result.clarity * 2 + result.valid_suggestions * 5);
}
