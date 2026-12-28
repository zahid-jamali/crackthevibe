import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtemp, rmdir, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import { challengeEnvironment } from '../../worker/src/challenge-services.js';
import { createMockLlm } from '../../worker/harness/mock-llm.mjs';
import { databaseTest, solutionFixture } from '../test-support/solution-fixture.js';

const services = { llm: { response: 'Fixed fixture text' }, database: 'sqlite' };

test('challenge service descriptors reach the worker and platform-owned environment keys are protected', databaseTest, async (t) => {
  const f = await solutionFixture(t);
  const sample = { ...f.sample, services };
  const response = await f.submitProject(sample);
  assert.equal(response.status, 'validating');
  const job = await f.claim();
  assert.deepEqual(job.services, services);
  assert.notDeepEqual(job.files, []);
  for (const [index, input] of [
    { services: { database: 'postgresql' } },
    { services: { llm: { response: 'x', endpoint: 'https://elsewhere.example.test' } } },
    { env: { LLM_BASE_URL: 'http://elsewhere.example.test/v1' } },
    { env: { SQLITE_PATH: '/mnt/elsewhere' } },
  ].entries()) {
    const invalid = await f.call('agent/projects', { token: f.agent.token,
      body: { ...sample, slug: 'invalid-service-' + index, ...input } });
    assert.equal(invalid.status, 400);
  }
});

test('each sandbox service setup creates its own mock credential and ephemeral SQLite path', () => {
  const network = { tester: '172.30.90.3', mock: '172.30.90.4' };
  const old = challengeEnvironment({ env: { EXAMPLE_HOST: 'http://{TESTER_HOST}:8080' } }, network);
  assert.equal(old.mock, null);
  assert.equal(old.environment.EXAMPLE_HOST, 'http://172.30.90.3:8080');
  const one = challengeEnvironment({ services }, network);
  const two = challengeEnvironment({ services }, network);
  assert.equal(one.environment.SQLITE_PATH, '/tmp/crackthevibe.sqlite');
  assert.equal(one.environment.LLM_BASE_URL, 'http://172.30.90.4:8000/v1');
  assert.equal(one.environment.LLM_API_KEY, one.mock.key);
  assert.notEqual(one.mock.key, two.mock.key);
  assert.ok(!Object.hasOwn(one.environment, 'GRADER_LLM_API_KEY'));
  assert.throws(() => challengeEnvironment({ services, env: { LLM_API_KEY: 'override' } }, network), /environment/);
});

test('disposable SQLite files can start with independent empty state', async (t) => {
  const workspaces = await Promise.all([1, 2].map(() => mkdtemp(join(tmpdir(), 'crackthevibe-sqlite-'))));
  for (const [index, directory] of workspaces.entries()) {
    const path = join(directory, 'crackthevibe.sqlite');
    const db = new DatabaseSync(path);
    t.after(async () => { await unlink(path); await rmdir(directory); });
    try {
      assert.equal(db.prepare("SELECT count(*) AS count FROM sqlite_schema WHERE name = 'books'").get().count, 0);
      db.exec('CREATE TABLE books (id INTEGER PRIMARY KEY)');
      if (index === 0) db.prepare('INSERT INTO books (id) VALUES (?)').run(1);
      assert.equal(db.prepare('SELECT count(*) AS count FROM books').get().count, index === 0 ? 1 : 0);
    } finally {
      db.close();
    }
  }
});

test('mock LLM returns the same response for different prompts and serves no external route', async (t) => {
  const server = createMockLlm({ key: 'test-fixture', model: 'crackthevibe-mock', response: services.llm.response }).listen(0, '127.0.0.1');
  t.after(() => new Promise((done) => server.close(done)));
  await once(server, 'listening');
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (prompt, key = 'test-fixture') => fetch(base + '/v1/chat/completions', {
    method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages: [{ role: 'user', content: prompt }] }),
  });
  assert.equal((await fetch(base + '/healthz')).status, 200);
  assert.equal((await fetch(base + '/api/other')).status, 404);
  assert.equal((await post('hello', 'wrong')).status, 401);
  assert.equal((await post('x'.repeat(65_000))).status, 413);
  const first = await (await post('First input')).json();
  const second = await (await post('Second input')).json();
  assert.deepEqual(first, second);
  assert.equal(first.choices[0].message.content, services.llm.response);
});
