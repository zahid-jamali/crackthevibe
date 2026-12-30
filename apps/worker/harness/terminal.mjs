import { spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { clearTimeout, setTimeout } from 'node:timers';
import { pathToFileURL } from 'node:url';

function capture(stream) {
  const buffer = Buffer.alloc(4096);
  let position = 0;
  let truncated = false;
  stream.on('data', (chunk) => {
    const count = chunk.copy(buffer, position);
    position += count;
    if (count < chunk.length) truncated = true;
  });
  return () => ({ text: buffer.subarray(0, position).toString('utf8').replaceAll('\0', '�'), truncated });
}

/** @param {string} entry Absolute path to the sandbox application entry. @param {string} input Learner stdin. @param {string[]} [args] */
export function runTerminal(entry, input, args = []) {
  return new Promise((resolve, reject) => {
    const start = performance.now();
    const child = spawn(process.execPath, [entry, ...args], { shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
    const stdout = capture(child.stdout);
    const stderr = capture(child.stderr);
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill('SIGKILL');
      child.stdin.destroy();
      child.stdout.destroy();
      child.stderr.destroy();
    }, 8000);
    child.stdin.on('error', (error) => {
      if (error.code !== 'EPIPE' && error.code !== 'ERR_STREAM_DESTROYED') reject(error);
    });
    child.once('error', (error) => { clearTimeout(timer); reject(error); });
    child.once('close', (exitCode) => {
      clearTimeout(timer);
      const out = stdout();
      const err = stderr();
      resolve({
        mode: 'terminal', exitCode, timedOut,
        stdout: out.text, stderr: err.text, truncated: out.truncated || err.truncated,
        durationMs: Math.min(15_000, Math.round(performance.now() - start)),
      });
    });
    child.stdin.end(input);
  });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { stdin, args } = JSON.parse(await readFile('/runner-input/request.json', 'utf8'));
  console.log(JSON.stringify({ response: await runTerminal(process.argv[2], stdin ?? '', args ?? []) }));
}
