import { spawn } from 'node:child_process';

/** @param {string[]} args Docker arguments. @param {number} [timeout] Command time limit in milliseconds. */
export function docker(args, timeout = 15_000) {
  return new Promise((resolve, reject) => {
    const child = spawn('docker', ['--host', 'unix:///var/run/docker.sock', ...args], {
      shell: false, stdio: ['ignore', 'pipe', 'pipe'], timeout, killSignal: 'SIGKILL',
    });
    let size = 0;
    let exceeded = false;
    const output = [];
    for (const stream of [child.stdout, child.stderr]) {
      stream.on('data', (chunk) => {
        size += chunk.length;
        if (size > 65_536) {
          exceeded = true;
          child.kill('SIGKILL');
        } else if (stream === child.stdout) {
          output.push(chunk);
        }
      });
    }
    child.once('error', reject);
    child.once('close', (code) => {
      if (exceeded || code !== 0) reject(new Error('Docker command failed or exceeded a limit'));
      else resolve(Buffer.concat(output).toString('utf8').trim());
    });
  });
}
