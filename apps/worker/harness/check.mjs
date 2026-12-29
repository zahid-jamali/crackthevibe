import { connect } from 'node:net';
import { run } from 'node:test';
import { setTimeout } from 'node:timers/promises';

const base = new URL(process.env.BASE_URL);
const files = process.argv.slice(2);
const tests = [];
let broken = files.length === 0;

function ready() {
  return new Promise((resolve) => {
    const socket = connect({ host: base.hostname, port: Number(base.port) });
    socket.setTimeout(400);
    const finish = (available) => { socket.destroy(); resolve(available); };
    socket.once('connect', () => finish(true));
    socket.once('error', () => finish(false));
    socket.once('timeout', () => finish(false));
  });
}

let available = false;
for (let attempt = 0; attempt < 25 && !available; attempt++) {
  available = await ready();
  if (!available) await setTimeout(200);
}

if (available && !broken) {
  for await (const event of run({ files, concurrency: 1, isolation: 'process' })) {
    if (event.type !== 'test:pass' && event.type !== 'test:fail') continue;
    const { details, name, skip, todo } = event.data;
    if (skip || todo) { broken = true; continue; }
    if (details.type === 'suite' || details.error?.failureType === 'subtestsFailed') continue;
    const ok = event.type === 'test:pass';
    if (!ok && details.error?.cause?.code !== 'ERR_ASSERTION') broken = true;
    if (tests.length >= 100) { broken = true; continue; }
    tests.push({ name: String(name).slice(0, 160) || 'Unnamed test', ok });
  }
}

if (!available || broken || !tests.length) {
  console.log(JSON.stringify({ passed: false, tests: [], error: available ? 'sandbox_checks_unavailable' : 'challenge_unreachable' }));
} else {
  console.log(JSON.stringify({ passed: tests.every(({ ok }) => ok), tests }));
}
