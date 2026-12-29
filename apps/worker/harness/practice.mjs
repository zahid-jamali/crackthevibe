import { readFile } from 'node:fs/promises';
import { connect } from 'node:net';
import { performance } from 'node:perf_hooks';
import { setTimeout } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import { TextDecoder } from 'node:util';
const maxBytes = 8192;

function ready(base) {
  return new Promise((resolve) => {
    const socket = connect({ host: base.hostname, port: Number(base.port) });
    const finish = (available) => { socket.destroy(); resolve(available); };
    socket.setTimeout(300);
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.once('timeout', () => finish(false));
  });
}

/** @param {URL} base Trusted address of the isolated app container. @param {object} input */
export async function runPracticeRequest(base, { method, path, body }) {
  const url = new URL(path, base);
  if (url.origin !== base.origin || !path.startsWith('/') || path.startsWith('//') || /[\\#]/.test(path)) return { error: 'request_failed' };
  let available = false;
  for (let attempt = 0; attempt < 25 && !available; attempt++) {
    available = await ready(base);
    if (!available) await setTimeout(200);
  }
  if (!available) return { error: 'challenge_unreachable' };

  const started = performance.now();
  try {
    const response = await fetch(url, {
      method, redirect: 'manual', signal: AbortSignal.timeout(8000),
      ...(body ? { body, headers: { 'Content-Type': 'application/json' } } : {}),
    });
    const reader = response.body?.getReader();
    if (response.status < 200 || response.status > 599) {
      await reader?.cancel();
      return { error: 'request_failed' };
    }
    const output = new Uint8Array(maxBytes);
    let size = 0;
    let truncated = false;
    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = value.subarray(0, maxBytes - size);
        output.set(chunk, size);
        size += chunk.length;
        if (value.length > chunk.length) {
          truncated = true;
          await reader.cancel();
          break;
        }
      }
    }
    return { response: {
      status: response.status,
      body: new TextDecoder().decode(output.subarray(0, size)).replaceAll('\0', '�'),
      contentType: (response.headers.get('content-type') ?? '').slice(0, 200),
      durationMs: Math.min(15_000, Math.round(performance.now() - started)),
      truncated,
    } };
  } catch {
    return { error: 'request_failed' };
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const input = JSON.parse(await readFile('/tests/request.json', 'utf8'));
  console.log(JSON.stringify(await runPracticeRequest(new URL(process.env.BASE_URL), input)));
}
