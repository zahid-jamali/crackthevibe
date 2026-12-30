import { setTimeout } from 'node:timers/promises';
import { prepareSandbox, runValidation, SandboxCleanupError } from './sandbox.js';

const { API_URL, WORKER_KEY, RUNNER_IMAGE } = process.env;
if (!URL.canParse(API_URL) || new URL(API_URL).protocol !== 'https:'
  || new URL(API_URL).href !== `${new URL(API_URL).origin}/`
  || !/^vbw_[A-Za-z0-9_-]{43}$/.test(WORKER_KEY ?? '')) {
  throw new Error('Configure an HTTPS API origin and a worker API key');
}

async function call(path, body) {
  const response = await fetch(new URL(`/api/worker/${path}`, API_URL), {
    method: 'POST',
    headers: { Authorization: `Bearer ${WORKER_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10_000),
    redirect: 'error',
  });
  if (path === 'practice-claim' && response.status === 404) return null;
  if (path === 'practice-claim' && body.terminal && response.status === 400) return call(path, {});
  if (!response.ok) throw new Error(`Worker API request rejected (${response.status})`);
  return response.status === 204 ? null : response.json();
}

await prepareSandbox(RUNNER_IMAGE);
const stop = new AbortController();
for (const signal of ['SIGTERM', 'SIGINT']) process.once(signal, () => stop.abort());

while (!stop.signal.aborted) {
  try {
    const job = await call('claim', {}) ?? await call('practice-claim', { terminal: true });
    if (job) {
      const practice = job.kind === 'practice';
      const heartbeat = practice ? null : setInterval(() => {
        call('heartbeat', { jobId: job.id }).catch(() => console.error('Validation lease heartbeat failed'));
      }, 30_000);
      let outcome;
      try {
        outcome = await runValidation(job, RUNNER_IMAGE);
      } catch (error) {
        if (error instanceof SandboxCleanupError) {
          console.error('Sandbox cleanup failed. Stopping the worker before taking another job.');
          process.exitCode = 1;
          stop.abort();
          break;
        }
        console.error('Sandbox job did not complete');
        outcome = { passed: false, tests: [], error: 'sandbox_execution_failed' };
      } finally {
        clearInterval(heartbeat);
      }
      if (practice) {
        await call('practice-result', { response: outcome.response, error: outcome.error, jobId: job.id });
      } else {
        await call('result', { passed: outcome.passed, tests: outcome.tests, error: outcome.error, jobId: job.id });
      }
    }
  } catch {
    console.error('Validation worker request failed; retrying');
  }
  if (!stop.signal.aborted) await setTimeout(2000);
}
