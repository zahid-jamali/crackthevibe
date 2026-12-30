import { randomUUID } from 'node:crypto';
import { chmod, lstat, mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { docker } from './docker.js';
import { isProjectPath } from '@crackthevibe/challenge-contract';
import { challengeEnvironment } from './challenge-services.js';

const label = 'crackthevibe.validation=1';
const workspace = 'crackthevibe-validation-';
const net = { cidr: '172.30.90.0/29', app: '172.30.90.2', tester: '172.30.90.3', mock: '172.30.90.4' };
const harness = fileURLToPath(new URL('../harness/check.mjs', import.meta.url));
const practiceHarness = fileURLToPath(new URL('../harness/practice.mjs', import.meta.url));
const terminalHarness = fileURLToPath(new URL('../harness/terminal.mjs', import.meta.url));
const mockHarness = fileURLToPath(new URL('../harness/mock-llm.mjs', import.meta.url));
const imageId = /^sha256:[a-f0-9]{64}$/;

export class SandboxCleanupError extends Error {}

async function createNetwork(name) {
  await docker(['network', 'create', '--label', label, '--driver', 'bridge', '--internal', '--ipv6=false',
    '--opt', 'com.docker.network.bridge.gateway_mode_ipv4=isolated', '--subnet', net.cidr, name]);
}

/** @param {string} image Immutable local image ID. */
export async function prepareSandbox(image) {
  if (process.platform !== 'linux' || !imageId.test(image)) throw new Error('An immutable Node.js image and a Linux worker are required');
  const runtimes = JSON.parse(await docker(['info', '--format', '{{json .Runtimes}}']));
  if (!Object.hasOwn(runtimes, 'runsc')) throw new Error('The runsc runtime is required');
  await docker(['image', 'inspect', image]);

  const containers = await docker(['ps', '-aq', '--filter', `label=${label}`]);
  for (const id of containers.split(/\s+/).filter(Boolean)) await docker(['rm', '-f', id]);
  const networks = await docker(['network', 'ls', '-q', '--filter', `label=${label}`]);
  for (const id of networks.split(/\s+/).filter(Boolean)) await docker(['network', 'rm', id]);
  for (const entry of await readdir(tmpdir(), { withFileTypes: true })) {
    if (!entry.isDirectory() || !/^crackthevibe-validation-[A-Za-z0-9]{6}$/.test(entry.name)) continue;
    const path = join(tmpdir(), entry.name);
    const stat = await lstat(path);
    if (stat.isDirectory() && stat.uid === process.getuid()) await rm(path, { recursive: true, force: true });
  }

  const probe = workspace + randomUUID();
  await createNetwork(probe);
  try {
    await docker(['run', '--rm', ...containerArgs(probe + '-runner', probe, net.app),
      image, 'node', '-e', 'const [major, minor] = process.versions.node.split(".").map(Number); if (major !== 22 || minor < 13) process.exit(1);']);
  } finally {
    await docker(['network', 'rm', probe]);
  }
}

async function writeBundle(root, files) {
  await mkdir(root);
  await chmod(root, 0o755);
  if (!Array.isArray(files) || files.length === 0 || files.length > 100) throw new Error('Invalid bundle');
  for (const { path, content } of files) {
    if (!isProjectPath(path) || typeof content !== 'string' || Buffer.byteLength(content) > 200_000) {
      throw new Error('Invalid project file');
    }
    const target = join(root, path);
    const parent = dirname(target);
    await mkdir(parent, { recursive: true });
    for (let directory = parent; directory !== root; directory = dirname(directory)) await chmod(directory, 0o755);
    await writeFile(target, content, { flag: 'wx' });
    await chmod(target, 0o644);
  }
}

function containerArgs(name, network, ip) {
  return ['--name', name, '--label', label, '--pull=never', '--runtime', 'runsc',
    '--network', network, '--ip', ip, '--read-only', '--tmpfs', '/tmp:rw,nosuid,nodev,noexec,size=64m,mode=1777',
    '--memory', '512m', '--memory-swap', '512m', '--cpus', '1', '--pids-limit', '128',
    '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges=true', '--user', '1000:1000', '--log-driver', 'none',
    '--dns', '127.0.0.1'];
}

function mount(src, dst) {
  if (src.includes(',')) throw new Error('Unsupported worker path');
  return ['--mount', `type=bind,src=${src},dst=${dst},readonly`];
}

async function startLlm(name, network, image, mock, deadline) {
  await docker(['run', '-d', ...containerArgs(name, network, net.mock), ...mount(mockHarness, '/runner/mock-llm.mjs'),
    '--env', `MOCK_LLM_KEY=${mock.key}`, '--env', `MOCK_LLM_MODEL=${mock.model}`,
    '--env', `MOCK_LLM_RESPONSE=${mock.response}`, image, 'node', '/runner/mock-llm.mjs'],
  Math.max(1, deadline - Date.now()));
  const probe = 'for(let i=0;i<25;i++){try{if((await fetch("http://127.0.0.1:8000/healthz",{signal:AbortSignal.timeout(300)})).ok)process.exit(0)}catch{}await new Promise(r=>setTimeout(r,100))}process.exit(1)';
  await docker(['exec', name, 'node', '--input-type=module', '-e', probe], Math.min(8000, Math.max(1, deadline - Date.now())));
}

/** @param {object} job Claimed validation bundle. @param {string} image Immutable local image ID. */
export async function runValidation(job, image) {
  if (job.runtime !== 'nodejs' || !imageId.test(image) || !isProjectPath(job.entry)
    || !/\.(?:js|mjs|cjs)$/.test(job.entry) || !job.files.some((file) => file.path === job.entry)) {
    throw new Error('Unsupported validation bundle');
  }
  const root = await mkdtemp(join(tmpdir(), workspace));
  const network = workspace + randomUUID();
  const app = network + '-app';
  const tester = network + '-tester';
  const appFiles = join(root, 'app');
  const testFiles = join(root, 'tests');
  let networkCreated = false;
  const started = [];
  const deadline = Date.now() + 60_000;
  const practice = job.kind === 'practice';
  const terminal = practice && job.request.mode === 'terminal';
  try {
    await writeBundle(appFiles, job.files);
    await writeBundle(testFiles, practice ? [{ path: 'request.json', content: JSON.stringify(job.request) }] : job.tests);
    await createNetwork(network);
    networkCreated = true;
    const { environment, mock } = challengeEnvironment(job, net);
    const extraEnv = Object.entries(environment).flatMap(([name, value]) => ['--env', `${name}=${value}`]);
    if (mock) {
      const mockName = network + '-mock';
      started.push(mockName);
      await startLlm(mockName, network, image, mock, deadline);
    }
    started.push(app);
    if (terminal) {
      const output = await docker(['run', ...containerArgs(app, network, net.app), ...mount(appFiles, '/challenge'),
        ...mount(testFiles, '/runner-input'), ...mount(terminalHarness, '/runner/terminal.mjs'),
        '--workdir', '/challenge', ...extraEnv, image, 'node', '/runner/terminal.mjs', `/challenge/${job.entry}`],
      Math.min(20_000, Math.max(1, deadline - Date.now())));
      return JSON.parse(output);
    }
    await docker(['run', '-d', ...containerArgs(app, network, net.app), ...mount(appFiles, '/challenge'),
      '--workdir', '/challenge', '--env', 'HOST=0.0.0.0', '--env', 'PORT=3000', ...extraEnv,
      image, 'node', `/challenge/${job.entry}`], Math.max(1, deadline - Date.now()));
    started.push(tester);
    const paths = practice ? [] : job.tests.filter((file) => /\.test\.(?:js|mjs|cjs)$/.test(file.path)).map((file) => `/tests/${file.path}`);
    const output = await docker(['run', ...containerArgs(tester, network, net.tester),
      ...mount(testFiles, '/tests'), ...mount(practice ? practiceHarness : harness, '/runner/check.mjs'), '--workdir', '/tests',
      '--env', `BASE_URL=http://${net.app}:3000`,
      image, 'node', '/runner/check.mjs', ...paths], Math.max(1, deadline - Date.now()));
    return JSON.parse(output);
  } finally {
    let cleanupFailed = false;
    if (started.length) {
      const results = await Promise.allSettled(started.map((name) => docker(['rm', '-f', name])));
      cleanupFailed = results.some(({ status }) => status === 'rejected');
    }
    if (networkCreated) await docker(['network', 'rm', network]).catch(() => { cleanupFailed = true; });
    await rm(root, { recursive: true, force: true }).catch(() => { cleanupFailed = true; });
    if (cleanupFailed) throw new SandboxCleanupError('Sandbox cleanup failed');
  }
}
