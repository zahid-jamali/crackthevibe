import { z } from 'zod';
import { isChallengeEnvName, isProjectPath, mockLlmVariables } from '@crackthevibe/challenge-contract';
import { agentProject, decideProject, listProjects, reviewProject, submitProject } from '../models/projects.js';
import { claimJob, extendJob, finishJob } from '../models/validation-jobs.js';
import { leaderboard, openWorkspace, readSubmission, submitSolution } from '../models/submissions.js';
import { listReportGrades, overrideReportGrade } from '../models/report-grades.js';
import { readInput, sendError, sendJson } from './auth.js';

export const slug = z.string().min(1).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const pageOffset = z.string().regex(/^(?:0|[1-9]\d{0,5})$/).transform(Number).pipe(z.number().max(100_000));
const points = z.number().int().min(1).max(10000);
const path = z.string().refine(isProjectPath);
function validText(value) {
  if (typeof value === 'string') return value.isWellFormed() && !value.includes('\0');
  if (!value || typeof value !== 'object') return true;
  return Object.entries(value).every(([key, item]) => validText(key) && validText(item));
}
const files = z.array(z.strictObject({
  path,
  content: z.string().refine((value) => Buffer.byteLength(value) <= 200_000 && !value.includes('\0')),
})).min(1).max(100);
const issue = z.strictObject({
  id: slug, title: z.string().trim().min(1).max(160),
  severity: z.enum(['high', 'medium', 'low']),
  description: z.string().min(1).max(4000), fix: z.string().min(1).max(4000),
});

const project = z.strictObject({
  slug,
  title: z.string().trim().min(1).max(120),
  summary: z.string().trim().min(1).max(400),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  points,
  runtime: z.literal('nodejs'),
  requirements: z.string().trim().min(1).max(20_000),
  entry: path,
  files,
  solution: files,
  tests: files,
  issues: z.array(issue).min(1).max(50),
  env: z.record(z.string().refine(isChallengeEnvName), z.string().max(2048)).refine((env) =>
    Object.keys(env).length <= 32 && Object.values(env).every((value) => !value.includes('\0'))),
  services: z.strictObject({
    llm: z.strictObject({ response: z.string().min(1).max(8000) }).optional(),
    database: z.literal('sqlite').optional(),
  }).optional(),
  comments: z.string().max(10_000),
}).refine((data) => {
  if (!validText(data) || data.files.length + data.solution.length + data.tests.length > 100) return false;
  if (data.services?.llm && mockLlmVariables.some((name) => Object.hasOwn(data.env, name))) return false;
  for (const bundle of [data.files, data.solution, data.tests]) {
    const paths = new Set(bundle.map((file) => file.path.toLowerCase()));
    if (paths.size !== bundle.length || [...paths].some((name) => {
      const parts = name.split('/');
      return parts.some((_, index) => index > 0 && paths.has(parts.slice(0, index).join('/')));
    })) return false;
  }
  return /\.(?:js|mjs|cjs)$/.test(data.entry)
    && [data.files, data.solution].every((bundle) => bundle.some((file) => file.path === data.entry))
    && data.tests.some((file) => /\.test\.(?:js|mjs|cjs)$/.test(file.path))
    && new Set(data.issues.map(({ id }) => id)).size === data.issues.length;
});

const decision = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('published'), points }),
  z.strictObject({ status: z.literal('rejected'), reason: z.string().trim().min(1).max(1000).refine(validText) }),
]);
const heartbeat = z.strictObject({ jobId: z.uuid() });
const result = heartbeat.extend({
  passed: z.boolean(),
  tests: z.array(z.strictObject({ name: z.string().min(1).max(160), ok: z.boolean() })).max(100),
  error: z.string().min(1).max(160).optional(),
}).refine((body) => body.error ? !body.passed : body.tests.length > 0 && body.passed === body.tests.every(({ ok }) => ok));
const empty = z.strictObject({});
const submission = z.strictObject({ slug, files, report: z.string().trim().max(20_000).optional() }).refine(validText);
const reportOverride = z.strictObject({
  score: z.number().int().min(0).max(100),
  reason: z.string().trim().min(1).max(1000).refine(validText),
});

async function json(req, res, schema, limit) {
  const input = await readInput(req, schema, limit);
  if (!input.status) return JSON.parse(input.body);
  if (input.status !== 400) res.setHeader('Connection', 'close');
  sendError(res, input.status, 'INVALID_INPUT', 'Send a valid JSON request.');
  return null;
}

/** @param {string} action @param {object} context Authorized project route context. */
export async function handleProjects(action, { req, res, pool, actor, value, offset }) {
  switch (action) {
    case 'submit': {
      const data = await json(req, res, project, 1_000_000);
      if (!data) return;
      const row = await submitProject(pool, actor, data);
      return row ? sendJson(res, 201, row) : sendError(res, 409, 'SLUG_TAKEN', 'This project slug is already in use.');
    }
    case 'status':
    case 'review': {
      const row = action === 'status' ? await agentProject(pool, actor, value) : await reviewProject(pool, value);
      return row ? sendJson(res, 200, row) : sendError(res, 404, 'NOT_FOUND', 'Project not found.');
    }
    case 'catalog':
    case 'queue':
      return sendJson(res, 200, await listProjects(pool, action === 'queue', value, action === 'catalog' ? actor : null));
    case 'leaderboard':
      return sendJson(res, 200, await leaderboard(pool, value));
    case 'reportGrades':
      return sendJson(res, 200, await listReportGrades(pool, value, offset));
    case 'reportOverride': {
      const data = await json(req, res, reportOverride);
      if (!data) return;
      const grade = await overrideReportGrade(pool, actor, value, data);
      return grade ? sendJson(res, 200, grade) : sendError(res, 409, 'GRADE_CONFLICT', 'This report is unavailable for override.');
    }
    case 'workspace': {
      const workspace = await openWorkspace(pool, actor, value);
      return workspace ? sendJson(res, 200, workspace) : sendError(res, 404, 'NOT_FOUND', 'Challenge not found.');
    }
    case 'submitSolution': {
      const data = await json(req, res, submission, 1_000_000);
      if (!data) return;
      const entry = await submitSolution(pool, actor, data);
      if (entry.status === 'missing') return sendError(res, 404, 'NOT_FOUND', 'Challenge not found.');
      if (entry.status === 'invalid_files') return sendError(res, 400, 'INVALID_FILES', 'Submit every original file using its original path.');
      if (entry.status === 'conflict') return sendError(res, 409, 'SUBMISSION_CONFLICT', 'You already have an active submission or this challenge is unavailable.');
      return sendJson(res, 201, entry);
    }
    case 'submissionResult': {
      const entry = await readSubmission(pool, actor, value);
      return entry ? sendJson(res, 200, entry) : sendError(res, 404, 'NOT_FOUND', 'Submission not found.');
    }
    case 'decision': {
      const data = await json(req, res, decision);
      if (!data) return;
      const row = await decideProject(pool, actor, value, data);
      return row ? sendJson(res, 200, row) : sendError(res, 409, 'STATE_CONFLICT', 'This project is no longer available for a decision.');
    }
    case 'claim': {
      if (!await json(req, res, empty)) return;
      const job = await claimJob(pool, actor);
      return job ? sendJson(res, 200, job) : res.writeHead(204).end();
    }
    case 'heartbeat':
    case 'result': {
      const data = await json(req, res, action === 'heartbeat' ? heartbeat : result, 32_000);
      if (!data) return;
      const owned = action === 'heartbeat' ? await extendJob(pool, actor, data.jobId) : await finishJob(pool, actor, data);
      return owned ? sendJson(res, 200, { success: true }) : sendError(res, 409, 'LEASE_CONFLICT', 'This job lease is unavailable.');
    }
  }
}
