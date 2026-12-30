import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readConfig } from '../src/config.js';
import { takeRequest } from '../src/models/rate-limits.js';
import { databaseTest, solutionFixture } from '../test-support/solution-fixture.js';

test('preview configuration requires a dedicated HTTPS hostname in production', () => {
  const config = {
    DATABASE_URL: 'postgresql://localhost/test', APP_URL: 'https://app.example.test',
    AUTH_SECRET: 'test-only-configuration-value-32-characters', NODE_ENV: 'production',
  };
  for (const invalid of ['https://app.example.test', 'https://app.example.test:444', 'http://preview.example.test', 'https://preview.example.test/path']) {
    assert.throws(() => readConfig({ ...config, PREVIEW_URL: invalid }), /PREVIEW_URL/);
  }
  assert.equal(readConfig({ ...config, PREVIEW_URL: 'https://preview.example.test/' }).PREVIEW_URL, 'https://preview.example.test');
});

test('preview capabilities serve only approved draft assets on the separate host', databaseTest, async (t) => {
  const host = 'preview.example.test';
  const { sample, call, callPreview, account, pool, publishedFixture } = await solutionFixture(t, { previewOrigin: `https://${host}` });
  const html = { path: 'web/index.html', content: '<h1>Preview fixture</h1><script src="./app.js"></script>' };
  const js = { path: 'web/app.js', content: 'document.title = "Fixture loaded";' };
  const files = [...sample.files, html, js];
  await publishedFixture({ ...sample, files });
  const { cookie } = await account('Preview learner');
  const endpoint = `previews/${sample.slug}`;
  const body = { entry: html.path, files };
  assert.equal((await call(endpoint, { body })).status, 401);
  assert.equal((await call(endpoint, { cookie, body, source: 'https://wrong.example.test' })).status, 403);
  assert.equal((await call(endpoint, { cookie, body: { ...body, entry: 'web/missing.html' } })).status, 400);
  assert.equal((await call(endpoint, { cookie, body: { ...body, files: files.slice(1) } })).status, 400);
  const created = await call(endpoint, { cookie, body });
  assert.equal(created.status, 201);
  const { url } = await created.json();
  const { pathname: path } = new URL(url);
  assert.equal(new URL(url).host, host);
  const createAsset = (file) => path.replace('web/index.html', file);
  assert.equal((await callPreview(path)).status, 404);
  assert.equal((await callPreview('/api/projects', { host })).status, 404);
  assert.equal((await callPreview(createAsset('server.js'), { host })).status, 404);
  const asset = await callPreview(path, { host });
  assert.equal(asset.status, 200);
  assert.equal(await asset.text(), html.content);
  assert.match(asset.headers.get('content-security-policy'), /sandbox allow-scripts; form-action 'none'/);
  assert.match(asset.headers.get('content-security-policy'), /frame-ancestors https:\/\/app.example.test/);
  assert.equal(asset.headers.get('cache-control'), 'no-store');
  assert.equal(asset.headers.get('referrer-policy'), 'no-referrer');
  const script = await callPreview(createAsset(js.path), { host });
  assert.equal(script.headers.get('access-control-allow-origin'), 'null');
  assert.equal(await script.text(), js.content);
  const { rows: [row] } = await pool.query('SELECT user_id FROM workspace_previews');
  for (let index = 0; index < 6; index++) await takeRequest(pool, 'preview-user', row.user_id, 60, 6, true);
  assert.equal((await call(endpoint, { cookie, body })).status, 429);
  await pool.query("UPDATE workspace_previews SET expires_at = now() - interval '1 second'");
  assert.equal((await callPreview(path, { host })).status, 404);
});
