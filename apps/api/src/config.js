import { z } from 'zod';

const schema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(?:ql)?$/ }),
  APP_URL: z.url({ protocol: /^https?$/ }),
  PREVIEW_URL: z.preprocess((value) => value === '' ? undefined : value, z.url({ protocol: /^https?$/ }).optional()),
  AUTH_SECRET: z.string().trim().min(32),
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
}).superRefine((env, ctx) => {
  if (!URL.canParse(env.APP_URL)) return;
  const url = new URL(env.APP_URL);
  if (url.href !== `${url.origin}/` || (env.NODE_ENV === 'production' && url.protocol !== 'https:')) {
    ctx.addIssue({ code: 'custom', path: ['APP_URL'], message: 'Use a bare HTTP(S) origin, with HTTPS in production' });
  }
  if (env.PREVIEW_URL && URL.canParse(env.PREVIEW_URL)) {
    const preview = new URL(env.PREVIEW_URL);
    if (preview.href !== `${preview.origin}/` || preview.hostname === url.hostname
      || (env.NODE_ENV === 'production' && preview.protocol !== 'https:')) {
      ctx.addIssue({ code: 'custom', path: ['PREVIEW_URL'], message: 'Use a separate bare origin, with HTTPS in production' });
    }
  }
});

/** @param {NodeJS.ProcessEnv} env API environment variables. */
export function readConfig(env) {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    throw new Error(`Invalid API configuration: ${parsed.error.issues.map(({ path }) => path.join('.')).join(', ')}`);
  }
  const appUrl = new URL(parsed.data.APP_URL);
  const mode = parsed.data.NODE_ENV;
  const loopbacks = ['127.0.0.1', 'localhost'];
  const appOrigins = mode === 'development' && loopbacks.includes(appUrl.hostname)
    ? loopbacks.map((host) => `${appUrl.protocol}//${host}${appUrl.port ? ':' + appUrl.port : ''}`)
    : [appUrl.origin];
  return { ...parsed.data, APP_URL: appUrl.origin, APP_ORIGINS: appOrigins,
    PREVIEW_URL: parsed.data.PREVIEW_URL ? new URL(parsed.data.PREVIEW_URL).origin : undefined };
}
