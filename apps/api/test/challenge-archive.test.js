import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { TextReader, TextWriter, Uint8ArrayReader, Uint8ArrayWriter, ZipReader, ZipWriter } from '@zip.js/zip.js';
import { readChallengeArchive } from '../src/challenges/archive.js';
import { takeRequest } from '../src/models/rate-limits.js';
import { issueKey } from '../src/models/api-keys.js';
import { databaseTest, solutionFixture } from '../test-support/solution-fixture.js';

const sample = JSON.parse(await readFile(new URL('../../../examples/shipping-quotes.json', import.meta.url), 'utf8'));

function challengeEntries(project, version = 1) {
  const { files, solution, tests, issues, requirements, summary, ...challenge } = project;
  const entries = [
    ['manifest.json', JSON.stringify({ formatVersion: version, type: 'debugging', challenge: { ...challenge, description: summary } })],
    ['requirements.md', requirements],
    ['hidden/report.json', JSON.stringify({ issues })],
  ];
  for (const [folder, bundle] of [['starter', files], ['reference', solution], ['hidden/tests', tests]]) {
    for (const file of bundle) entries.push([`${folder}/${file.path}`, file.content]);
  }
  return entries;
}

async function zip(entries) {
  const archive = new ZipWriter(new Uint8ArrayWriter(), { useWebWorkers: false });
  for (const [name, content, options] of entries) {
    await archive.add(name, typeof content === 'string' ? new TextReader(content) : new Uint8ArrayReader(content), options);
  }
  return archive.close();
}

async function unpack(bytes) {
  const archive = new ZipReader(new Uint8ArrayReader(bytes), { useWebWorkers: false, checkCrc32: true });
  try {
    const files = [];
    for await (const entry of archive.getEntriesGenerator()) {
      files.push({ path: entry.filename, content: await entry.getData(new TextWriter()) });
    }
    return files;
  } finally {
    await archive.close();
  }
}

test('v1 ZIP packages normalize to the existing challenge schema', async () => {
  const entries = challengeEntries(sample);
  entries.push(['starter/', '', { directory: true }]);
  assert.deepEqual(await readChallengeArchive(await zip(entries)), { data: sample });
});

test('challenge packages reject unsupported formats, missing sections and nonportable entries', async () => {
  const entries = challengeEntries(sample);
  const cases = [
    challengeEntries(sample, 2),
    entries.filter(([name]) => name !== 'hidden/report.json'),
    [...entries, ['private-notes.txt', 'Unexpected section']],
    [...entries, [`starter/${sample.entry.toUpperCase()}`, 'Conflicting file']],
    [...entries, ['starter/CON.js', 'Reserved filename']],
    [...entries, ['starter/link.txt', 'server.js', { unixMode: 0o120777 }]],
    [...entries, ['starter/binary.txt', new Uint8Array([255])]],
  ];
  for (const entries of cases) assert.deepEqual(await readChallengeArchive(await zip(entries)), { status: 400 });
  assert.deepEqual(await readChallengeArchive(Buffer.from('Not a ZIP')), { status: 400 });
});

test('archive and expanded byte budgets apply before project creation', async () => {
  const entries = challengeEntries(sample);
  assert.deepEqual(await readChallengeArchive(new Uint8Array(1_000_001)), { status: 413 });
  assert.deepEqual(await readChallengeArchive(await zip([...entries, ['starter/large.txt', 'a'.repeat(200_001)]])), { status: 413 });
  assert.deepEqual(await readChallengeArchive(await zip([...entries,
    ...Array.from({ length: 6 }, (_, index) => [`starter/file-${index}.txt`, 'a'.repeat(170_000)]),
  ])), { status: 413 });
});

test('agents submit and revise ZIPs and published downloads contain only starter files', databaseTest, async (t) => {
  const { account, agent, call, claim, pool, result, superadmin, worker } = await solutionFixture(t);
  const collection = 'agent/projects';
  const agentPath = `${collection}/${sample.slug}`;
  const agentDownload = `${agentPath}/starter.zip`;
  const learnerDownload = `projects/${sample.slug}/starter.zip`;
  const initial = await zip(challengeEntries(sample));
  const learner = await account('ZIP learner');
  const other = await issueKey(pool, 'agent', 'Other ZIP author');
  assert.equal((await call(collection, { zip: initial, cookie: learner.cookie })).status, 401);
  assert.equal((await call(collection, { zip: initial, token: worker.token })).status, 401);
  assert.equal((await call(collection, { zip: Buffer.from('invalid ZIP'), token: agent.token })).status, 400);
  assert.equal((await call(collection, { zip: new Uint8Array(1_000_001), token: agent.token })).status, 413);
  assert.equal((await call(collection, { zip: initial, token: agent.token })).status, 201);
  assert.equal((await call(agentDownload, { token: agent.token })).status, 404);
  assert.equal((await call(learnerDownload, { cookie: learner.cookie })).status, 404);

  for (let index = 0; index < 2; index++) {
    const job = await claim();
    assert.deepEqual(job.tests, sample.tests);
    assert.deepEqual(job.files, job.kind === 'check_original' ? sample.files : sample.solution);
    assert.equal((await result(job, job.kind === 'check_solution')).status, 200);
  }
  const revised = { ...sample, summary: 'Updated challenge description' };
  const update = await zip(challengeEntries(revised));
  assert.equal((await call(agentPath, { method: 'PUT', zip: update, token: other.token })).status, 404);
  const saved = await call(agentPath, { method: 'PUT', zip: update, token: agent.token });
  assert.equal(saved.status, 200);
  assert.equal((await saved.json()).revision, 2);
  for (let index = 0; index < 2; index++) {
    const job = await claim();
    assert.equal((await result(job, job.kind === 'check_solution')).status, 200);
  }
  const reviewer = await superadmin();
  const decision = await call(`admin/projects/${sample.slug}/decision`, {
    cookie: reviewer, body: { status: 'published', revision: 2, points: 100 },
  });
  assert.equal(decision.status, 200);
  assert.equal((await call(agentDownload)).status, 401);
  assert.equal((await call(learnerDownload, { token: agent.token })).status, 401);
  assert.equal((await call('projects/UPPERCASE/starter.zip', { cookie: learner.cookie })).status, 400);
  assert.equal((await call('agent/projects/UPPERCASE/starter.zip', { token: other.token })).status, 400);
  for (const [path, credentials] of [[agentDownload, { token: other.token }], [learnerDownload, { cookie: learner.cookie }]]) {
    const download = await call(path, credentials);
    assert.equal(download.status, 200);
    assert.equal(download.headers.get('Content-Type'), 'application/zip');
    assert.equal(download.headers.get('Content-Disposition'), `attachment; filename="${sample.slug}-starter.zip"`);
    assert.equal(download.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(await unpack(new Uint8Array(await download.arrayBuffer())), sample.files);
  }

  const ip = '192.0.2.101';
  for (let index = 0; index < 120; index++) await takeRequest(pool, 'projects-ip:user', ip, 60, 120);
  assert.equal((await call(learnerDownload, { cookie: learner.cookie, ip })).status, 429);
  for (let index = 0; index < 30; index++) await takeRequest(pool, 'agent', other.id, 3600, 30, true);
  assert.equal((await call(agentDownload, { token: other.token })).status, 429);
  assert.equal((await call(collection, { zip: initial, token: other.token })).status, 429);
});
