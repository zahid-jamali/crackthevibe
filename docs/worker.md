# Worker

A standalone Node.js app. Install it on any Linux VPS, give it a key, and it starts taking jobs.

## Add a worker
1. Superadmin: Workers -> Create -> copy the key (shown once).
2. On the VPS: install Docker and gVisor, copy `worker/`, set `.env`:
   `API_URL`, `WORKER_KEY`, `CONCURRENCY=2`, `DOCKER_RUNTIME=runsc`
3. Build the runner image and start with PM2.

Any number of workers can run at once. Revoking a key stops that worker.

## One job
1. Claim. Write files to a fresh temp folder; reject unsafe paths.
2. Create an `--internal` Docker network with a fixed subnet per slot.
3. Start the **app** container, then a separate **tester** container that calls it over HTTP.
4. Use IP addresses (Docker DNS does not work with gVisor on custom networks).
5. Send heartbeats; report results; always remove containers, network and temp files.

User code and hidden tests are never in the same container.

## Container flags
`--runtime=runsc --read-only --tmpfs /tmp:size=64m --memory=512m --cpus=1 --pids-limit=128
--cap-drop=ALL --security-opt=no-new-privileges --user 1000:1000`
Code is mounted read-only. No docker socket. Overall timeout 60 s, then `docker kill`. Cap output size.

## Host
- Refuse to start if the runtime is not `runsc` (development override only).
- Firewall: block traffic from the sandbox subnets to the host and to `169.254.169.254`; verify it.
- Dedicated machine: no database, no other apps, no cloud IAM permissions.

## Dependencies
No `npm install` at run time. The runner image has an allowlist (start with `express`, `zod`).

## Results
Return test names and pass/fail only. Assertion details can leak hidden tests.

## Oracle free tier
ARM (arm64), so build images on the worker. Start with concurrency 2. Keep a setup script, since idle instances can be reclaimed.
