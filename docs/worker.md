# Worker

A standalone Node.js app. Install it on any Linux VPS, give it a key, and it starts taking jobs.

## Add a worker
1. On the primary server, run `npm run api:key -- create worker "Validation worker"` and copy the key shown once.
2. On a dedicated Linux VPS, install Node.js 22, Docker Engine with isolated bridge gateway support, and the gVisor `runsc` runtime. Check out the repo without private environment files and install the worker workspace with `npm ci --workspace @crackthevibe/worker --omit=dev`. Configure the host firewall before starting the worker.
3. Pull `node:22-bookworm-slim` on the worker. Use its local image ID from `docker image inspect --format '{{.Id}}' node:22-bookworm-slim` as `RUNNER_IMAGE`. Set the HTTPS app origin in `API_URL` and the worker key in `WORKER_KEY`.
4. Put the worker settings in `apps/worker/.env` and run `npm start --workspace @crackthevibe/worker` from the root. Under PM2, run one worker process per host. Use an environment file readable only by the worker operator.

Workers can run on separate hosts concurrently. Startup removes containers and networks labeled for this runner and probes the image under `runsc` before claiming work. Revoking a key stops new claims and rejects authenticated requests using that key.

## One job
1. Claim. Write files to a fresh temp folder; reject unsafe paths.
2. Create an isolated, IPv4-only `--internal` Docker bridge with subnet `172.30.90.0/29`.
3. When requested, start a separate **mock LLM** container and wait for it to be ready. Start the **app** container, then a separate **tester** container that calls it over HTTP. An opted-in SQLite file lives on the app's fresh `/tmp` mount.
4. Use IP addresses (Docker DNS does not work with gVisor on custom networks).
5. Send heartbeats; report results; remove containers, network and temp files in cleanup. Validation and learner submission jobs use the same isolation and limits.

User code and hidden tests are never in the same container.

When the grading queue is empty, the worker can claim a practice request. It starts a fresh app in the same isolated network and runs a trusted HTTP client from the tester container. The tester targets the app address only, does not follow redirects, and returns a bounded text response. Practice jobs carry only the learner draft and sandbox configuration.
Terminal practice uses the same resource limits and a fixed Node.js command inside the sandbox. The wrapper passes the submitted text to standard input, captures standard output and standard error, and stops the program after eight seconds. Any input file mounted for a terminal run belongs to that run.

The mock container mounts the trusted fixed-response server only. Its credential is generated for the job. The app receives that credential and the mock's private address. The report grader's provider settings remain on the primary server.

## Container flags
`--runtime=runsc --read-only --tmpfs /tmp:size=64m --memory=512m --cpus=1 --pids-limit=128
--cap-drop=ALL --security-opt=no-new-privileges --user 1000:1000`
Code is mounted read-only. No docker socket. Overall timeout 60 s, then `docker kill`. Cap output size.

## Host
- Refuse to start if the `runsc` runtime is unavailable.
- Firewall: block traffic from the sandbox subnets to the host and to `169.254.169.254`; verify it.
- Dedicated machine: no database, no other apps, no cloud IAM permissions.

## Dependencies
The sample runner uses the preloaded Node.js image and built-in modules. It does not pull images or install dependencies for a job.

## Results
Return test names and pass/fail to the worker API only. It stores aggregate checks. Captured sandbox logs and assertion details are excluded from browser and agent responses.
The worker distinguishes an unreachable app from an incomplete test suite. The API maps those outcomes to fixed review messages and never returns raw worker errors.

## Oracle free tier
Use the architecture-matched Node.js image and a gVisor release supporting that host. Keep a setup script, since idle instances can be reclaimed.
