import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { readGraderConfig } from '../src/grader/provider.js';

/** @param {import('node:test').TestContext} t @param {object} [options] */
export async function testProvider(t, { score = { matched_issue_ids: [], clarity: 0, valid_suggestions: 0 }, status = 200, envelope } = {}) {
  const calls = [];
  const key = randomBytes(24).toString('hex');
  const server = createServer(async (req, res) => {
    const parts = [];
    for await (const chunk of req) parts.push(chunk);
    calls.push({ path: req.url, authorized: req.headers.authorization === `Bearer ${key}`,
      body: JSON.parse(Buffer.concat(parts).toString('utf8')) });
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(envelope ?? {
      choices: [{ finish_reason: 'stop', message: { content: JSON.stringify(score) } }],
    }));
  }).listen(0, '127.0.0.1');
  t.after(() => new Promise((done) => server.close(done)));
  await once(server, 'listening');
  const config = readGraderConfig({
    NODE_ENV: 'test', DATABASE_URL: 'postgresql://127.0.0.1/test',
    GRADER_LLM_BASE_URL: `http://127.0.0.1:${server.address().port}/v1`,
    GRADER_LLM_API_KEY: key, GRADER_LLM_MODEL: 'fixture-model',
  });
  return { config, calls };
}
