import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { runPracticeRequest } from '../harness/practice.mjs';
import { runTerminal } from '../harness/terminal.mjs';

test('practice HTTP returns bounded text and keeps redirects as responses', async (t) => {
  let redirected = false;
  const server = createServer((req, res) => {
    if (req.url === '/redirect') return res.writeHead(302, { Location: '/target' }).end();
    if (req.url === '/target') redirected = true;
    res.writeHead(201, { 'Content-Type': 'text/plain' });
    res.end('x'.repeat(10_000));
  }).listen(0, '127.0.0.1');
  t.after(() => new Promise((done) => server.close(done)));
  await once(server, 'listening');
  const base = new URL(`http://127.0.0.1:${server.address().port}`);
  const display = await runPracticeRequest(base, { method: 'GET', path: '/response' });
  assert.equal(display.response.status, 201);
  assert.equal(display.response.body.length, 8192);
  assert.equal(display.response.truncated, true);
  assert.equal(display.response.contentType, 'text/plain');
  const redirect = await runPracticeRequest(base, { method: 'GET', path: '/redirect' });
  assert.equal(redirect.response.status, 302);
  assert.equal(redirected, false);
  assert.deepEqual(await runPracticeRequest(base, { method: 'GET', path: 'https://example.test/' }), { error: 'request_failed' });
});

test('terminal captures stdin, output streams and exit code within the output budget', async () => {
  const entry = fileURLToPath(new URL('./fixtures/terminal-echo.mjs', import.meta.url));
  const short = await runTerminal(entry, 'hello\n');
  assert.equal(short.stdout, 'Read: hello\n');
  assert.equal(short.stderr, 'fixture diagnostic');
  assert.equal(short.exitCode, 3);
  assert.equal(short.timedOut, false);
  assert.equal(short.truncated, false);
  const long = await runTerminal(entry, 'x'.repeat(5000));
  assert.equal(long.stdout.length, 4096);
  assert.equal(long.truncated, true);
});
