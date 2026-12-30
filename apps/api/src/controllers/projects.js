import { z } from 'zod';
import { readChallengeArchive, writeStarterArchive } from '../challenges/archive.js';
import { files, maxPackageBytes, points, project, slug, validText } from '../challenges/schema.js';
import { agentProject, decideProject, listProjects, publishedStarter, retryValidation, reviewProject, reviseProject, submitProject } from '../models/projects.js';
import { claimJob, extendJob, finishJob } from '../models/validation-jobs.js';
import { leaderboard, openWorkspace, readSubmission, submitSolution } from '../models/submissions.js';
import { listReportGrades, overrideReportGrade } from '../models/report-grades.js';
import { claimPracticeRun, createPracticeRun, finishPracticeRun, readPracticeRun } from '../models/practice-runs.js';
import { listAccounts } from '../models/admin-accounts.js';
import { addProjectComment, hideProjectComment, listProjectComments } from '../models/project-comments.js';
import { createWorkspacePreview } from '../models/workspace-previews.js';
import { isProjectPath } from '@crackthevibe/challenge-contract';
import { contentType, readBody, readInput, sendError, sendJson } from './auth.js';

export const pageOffset = z.string().regex(/^(?:0|[1-9]\d{0,5})$/).transform(Number).pipe(z.number().max(100_000));

const decision = z.discriminatedUnion('status', [
  z.strictObject({ status: z.literal('published'), points, revision: z.int32().positive().optional() }),
  z.strictObject({ status: z.literal('rejected'), reason: z.string().trim().min(1).max(1000).refine(validText), revision: z.int32().positive().optional() }),
]);
const heartbeat = z.strictObject({ jobId: z.uuid() });
const result = heartbeat.extend({
  passed: z.boolean(),
  tests: z.array(z.strictObject({ name: z.string().min(1).max(160), ok: z.boolean() })).max(100),
  error: z.string().min(1).max(160).optional(),
}).refine((body) => body.error ? !body.passed : body.tests.length > 0 && body.passed === body.tests.every(({ ok }) => ok));
const empty = z.strictObject({});
const practiceClaim = z.strictObject({ terminal: z.literal(true).optional() });
const retry = z.strictObject({ revision: z.int32().positive() });
const commentInput = z.strictObject({ body: z.string().trim().min(1).max(1500).refine(validText) });
const previewInput = z.strictObject({
  files,
  entry: z.string().refine(isProjectPath).regex(/\.html$/i),
}).refine(validText);
const submission = z.strictObject({ slug, files, report: z.string().trim().max(20_000).optional() }).refine(validText);
const practice = z.strictObject({
  files,
  request: z.union([z.strictObject({
    method: z.enum(['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']),
    path: z.string().max(2048).regex(/^\/(?!\/)[\x21-\x7e]*$/).refine((path) => !/[\\#]/.test(path)),
    body: z.string().max(8192).optional(),
  }).refine(({ method, body }) => !body || !['GET', 'HEAD'].includes(method)),
  z.strictObject({ mode: z.literal('terminal'), stdin: z.string().max(8192).optional(),
    args: z.array(z.string().max(256)).max(16).optional() })]),
}).refine(validText);
const practiceOutcome = z.union([
  heartbeat.extend({ error: z.enum(['challenge_unreachable', 'request_failed', 'sandbox_execution_failed']) }),
  heartbeat.extend({
    response: z.union([z.strictObject({
      status: z.number().int().min(200).max(599),
      body: z.string().max(8192).refine(validText),
      contentType: z.string().max(200).refine(validText),
      truncated: z.boolean(),
      durationMs: z.number().int().min(0).max(15_000),
    }), z.strictObject({
      mode: z.literal('terminal'),
      exitCode: z.number().int().min(0).max(255).nullable(),
      stdout: z.string().max(4096).refine(validText),
      stderr: z.string().max(4096).refine(validText),
      timedOut: z.boolean(),
      truncated: z.boolean(),
      durationMs: z.number().int().min(0).max(15_000),
    })]),
  }),
]);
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

async function projectInput(req, res) {
  if (contentType(req) !== 'application/zip') return json(req, res, project, maxPackageBytes);
  const upload = await readBody(req, 'application/zip', maxPackageBytes);
  if (upload.status) {
    sendError(res, upload.status, 'PACKAGE_TOO_LARGE', 'Send a ZIP archive of at most 1 MB.');
    return null;
  }
  const result = await readChallengeArchive(upload.bytes);
  if (result.data) return result.data;
  if (result.status === 413) {
    sendError(res, 413, 'PACKAGE_TOO_LARGE', 'Reduce the package size or number of files.');
  } else {
    sendError(res, 400, 'INVALID_PACKAGE', 'Send a valid v1 debugging ZIP with a manifest, requirements, starter, reference, tests and hidden report.');
  }
  return null;
}

/** @param {string} action @param {object} context Authorized project route context. */
export async function handleProjects(action, { req, res, pool, actor, value, offset, status, config }) {
  switch (action) {
    case 'submit': {
      const data = await projectInput(req, res);
      if (!data) return;
      const row = await submitProject(pool, actor, data);
      return row ? sendJson(res, 201, row) : sendError(res, 409, 'SLUG_TAKEN', 'This project slug is already in use.');
    }
    case 'status':
    case 'review': {
      const row = action === 'status' ? await agentProject(pool, actor, value) : await reviewProject(pool, value);
      return row ? sendJson(res, 200, row) : sendError(res, 404, 'NOT_FOUND', 'Project not found.');
    }
    case 'revise': {
      const data = await projectInput(req, res);
      if (!data) return;
      if (data.slug !== value) return sendError(res, 400, 'INVALID_INPUT', 'The payload slug must match the project path.');
      const row = await reviseProject(pool, actor, data);
      if (!row) return sendError(res, 404, 'NOT_FOUND', 'Project not found.');
      if (row.status !== 'validating') return sendError(res, 409, 'STATE_CONFLICT', 'Only projects awaiting review or that failed validation or review can be revised.');
      return sendJson(res, 200, row);
    }
    case 'starter': {
      const row = await publishedStarter(pool, value);
      return row ? sendJson(res, 200, row) : sendError(res, 404, 'NOT_FOUND', 'Published challenge not found.');
    }
    case 'starterZip': {
      const row = await publishedStarter(pool, value);
      if (!row) return sendError(res, 404, 'NOT_FOUND', 'Published challenge not found.');
      const archive = await writeStarterArchive(row.files);
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Length': archive.byteLength,
        'Content-Disposition': `attachment; filename="${value}-starter.zip"`,
      });
      return res.end(archive);
    }
    case 'agentCatalog':
    case 'catalog':
    case 'queue':
      return sendJson(res, 200, await listProjects(pool, action === 'queue', value, action === 'catalog' ? actor : null, status));
    case 'accounts':
      return sendJson(res, 200, await listAccounts(pool, value));
    case 'moderateComments':
      return sendJson(res, 200, await listProjectComments(pool, offset));
    case 'comments':
      return sendJson(res, 200, await listProjectComments(pool, offset, value));
    case 'addComment': {
      const data = await json(req, res, commentInput, 10_000);
      if (!data) return;
      const comment = await addProjectComment(pool, actor, value, data.body);
      return comment ? sendJson(res, 201, comment) : sendError(res, 404, 'NOT_FOUND', 'Published challenge not found.');
    }
    case 'hideComment': {
      if (!await json(req, res, empty)) return;
      const comment = await hideProjectComment(pool, actor, value);
      return comment ? sendJson(res, 200, comment) : sendError(res, 404, 'NOT_FOUND', 'Visible comment not found.');
    }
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
    case 'createPractice': {
      const data = await json(req, res, practice, maxPackageBytes);
      if (!data) return;
      const run = await createPracticeRun(pool, actor, { slug: value, ...data });
      if (run.status === 'missing') return sendError(res, 404, 'NOT_FOUND', 'Challenge not found.');
      if (run.status === 'invalid_files') return sendError(res, 400, 'INVALID_FILES', 'Run with the original project paths.');
      if (run.status === 'conflict') return sendError(res, 409, 'RUN_CONFLICT', 'Wait for your active practice run to finish.');
      return sendJson(res, 202, run);
    }
    case 'readPractice':
      return sendJson(res, 200, { run: await readPracticeRun(pool, actor, value) });
    case 'createPreview': {
      if (!config.PREVIEW_URL) return sendError(res, 503, 'PREVIEW_UNAVAILABLE', 'The preview host has not been configured.');
      const data = await json(req, res, previewInput, maxPackageBytes);
      if (!data) return;
      const preview = await createWorkspacePreview(pool, actor, { slug: value, ...data });
      if (preview.status === 'missing') return sendError(res, 404, 'NOT_FOUND', 'Published challenge not found.');
      if (preview.status) return sendError(res, 400, 'INVALID_PREVIEW', 'Choose an HTML file from the original paths.');
      return sendJson(res, 201, {
        url: `${config.PREVIEW_URL}/_preview/${preview.id}/${data.entry}`, expiresAt: preview.expiresAt,
      });
    }
    case 'decision': {
      const data = await json(req, res, decision);
      if (!data) return;
      const row = await decideProject(pool, actor, value, data);
      return row ? sendJson(res, 200, row) : sendError(res, 409, 'STATE_CONFLICT', 'This project is no longer available for a decision.');
    }
    case 'retryValidation': {
      const data = await json(req, res, retry);
      if (!data) return;
      const row = await retryValidation(pool, actor, value, data.revision);
      return row ? sendJson(res, 202, row) : sendError(res, 409, 'STATE_CONFLICT', 'Only the current failed revision can be retried.');
    }
    case 'claim':
    case 'practiceClaim': {
      const options = await json(req, res, action === 'claim' ? empty : practiceClaim);
      if (!options) return;
      const job = action === 'claim' ? await claimJob(pool, actor) : await claimPracticeRun(pool, actor, Boolean(options.terminal));
      return job ? sendJson(res, 200, job) : res.writeHead(204).end();
    }
    case 'practiceResult': {
      const data = await json(req, res, practiceOutcome, 60_000);
      if (!data) return;
      const owned = await finishPracticeRun(pool, actor, data);
      return owned ? sendJson(res, 200, { success: true }) : sendError(res, 409, 'LEASE_CONFLICT', 'This practice lease is unavailable.');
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
