import { z } from 'zod';
import { isChallengeEnvName, isProjectPath, mockLlmVariables } from '@crackthevibe/challenge-contract';

export const maxPackageBytes = 1_000_000;
export const maxFileBytes = 200_000;
export const maxBundleFiles = 100;
export const slug = z.string().min(1).max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
export const points = z.number().int().min(1).max(10000);
const path = z.string().refine(isProjectPath);

/** @param {unknown} value Text or structured JSON destined for PostgreSQL. */
export function validText(value) {
  if (typeof value === 'string') return value.isWellFormed() && !value.includes('\0');
  if (!value || typeof value !== 'object') return true;
  return Object.entries(value).every(([key, item]) => validText(key) && validText(item));
}

export const files = z.array(z.strictObject({
  path,
  content: z.string().refine((value) => Buffer.byteLength(value) <= maxFileBytes && !value.includes('\0')),
})).min(1).max(maxBundleFiles);

const issue = z.strictObject({
  id: slug, title: z.string().trim().min(1).max(160),
  severity: z.enum(['high', 'medium', 'low']),
  description: z.string().min(1).max(4000), fix: z.string().min(1).max(4000),
});
const issues = z.array(issue).min(1).max(50);
const description = z.string().trim().min(1).max(400);
const metadata = z.strictObject({
  slug,
  title: z.string().trim().min(1).max(120),
  difficulty: z.enum(['easy', 'medium', 'hard']),
  points,
  runtime: z.literal('nodejs'),
  entry: path,
  env: z.record(z.string().refine(isChallengeEnvName), z.string().max(2048)).refine((env) =>
    Object.keys(env).length <= 32 && Object.values(env).every((value) => !value.includes('\0'))),
  services: z.strictObject({
    llm: z.strictObject({ response: z.string().min(1).max(8000) }).optional(),
    database: z.literal('sqlite').optional(),
  }).optional(),
  comments: z.string().max(10_000),
});

export const manifest = z.strictObject({
  formatVersion: z.literal(1),
  type: z.literal('debugging'),
  challenge: metadata.extend({
    description,
    env: metadata.shape.env.default({}),
    comments: metadata.shape.comments.default(''),
  }),
});

export const hiddenReport = z.strictObject({ issues });

export const project = metadata.extend({
  summary: description,
  requirements: z.string().trim().min(1).max(20_000),
  files,
  solution: files,
  tests: files,
  issues,
}).refine((data) => {
  if (!validText(data) || data.files.length + data.solution.length + data.tests.length > maxBundleFiles) return false;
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
