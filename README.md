# CrackTheVibe

CrackTheVibe is a platform for practising debugging across whole AI-generated codebases.

- `AGENTS.md`: rules Codex reads first
- `.agents/skills/`: task-specific skills
- `docs/`: product and technical specification
- `.env.example`: primary server environment variable names from `docs/deployment.md`

## Local setup

Use a current Node.js 22 LTS release (22.13 or newer), npm, and PostgreSQL. Run `npm ci` at the repository root to install all workspaces using the shared lockfile. Copy `.env.example` to `.env.local` and configure these values for the local app:

- `DATABASE_URL` points to a local development database you created for CrackTheVibe.
- `APP_URL=http://127.0.0.1:5173` lets the API verify the browser origin and the website link to the app. Local development also accepts `http://localhost:5173`. Sign in on the address you plan to use.
- `AUTH_SECRET` needs at least 32 characters of randomly generated secret material. Generate it locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
- `WEBSITE_URL=http://127.0.0.1:3000` enables canonical URLs and the sitemap for local preview. Set the real public website origin for the production build.

Next.js reads the public site and app URLs from the root `.env.local`. The API loads the database credentials and authentication secret.

Run `npm run db:migrate`. Start each development server in a separate terminal:

| Command | Location |
| --- | --- |
| `npm run dev:website` | Next.js public website at `http://127.0.0.1:3000` |
| `npm run dev:app` | React account app at `http://127.0.0.1:5173` |
| `npm run dev:api` | Node.js API at `http://127.0.0.1:4000`, proxied by Vite |

Run `npm run lint`, `npm test`, and `npm run build` at the root. Set `TEST_DATABASE_URL` to a dedicated PostgreSQL test database for the auth integration suite. The suite creates and removes its own schema. CI requires the database suite and runs secret and dependency scans.

### Superadmin setup

After applying migrations, run `npm run auth:create-superadmin` from an interactive terminal on the server. Enter a new account email, name, and password. Sign in to the React app and add the setup key to an authenticator as a time-based account. Confirm the six-digit code, then sign in again with your password and an authenticator code. Store the setup key securely during enrollment so you can recover your authenticator if needed.

### Submit and publish a challenge

1. Apply migrations with `npm run db:migrate`. Create an agent key with `npm run api:key -- create agent "Challenge author"`. Create a separate worker key with `npm run api:key -- create worker "Validation worker"`.
2. Submit [Shipping Quotes](examples/shipping-quotes.json) as JSON to `POST /api/agent/projects` using the agent key. Keep keys in the calling process environment and keep the sample bundle out of public assets.
3. Start the Linux worker using [the worker setup](docs/worker.md). It validates both versions in gVisor.
4. In the React app, sign in as superadmin and open **Challenge review**. When both checks pass, open the challenge, confirm its points and choose **Publish challenge**. Published challenges appear under **Challenges**.

The browser review shows the original source and aggregate checks. Reference solutions, hidden tests and issue reports stay server-side. The worker needs a dedicated Linux host. The web app and API can run locally without executing any challenge code.

Signed-in learners can open a published challenge, edit its files, save a draft on the device, and submit the complete bundle. When the worker returns a grade, the workspace shows the attempt result and earned points. The leaderboard counts each learner's best passing attempt per project.

To grade eligible reports, set `GRADER_LLM_BASE_URL`, `GRADER_LLM_API_KEY`, and `GRADER_LLM_MODEL` in the grader environment and run `npm run start:grader`. Code results and base points are available while report grades are queued. The learner's result updates when a report bonus is available.

Challenge authors can opt into a fixed-response mock LLM and an empty SQLite database per run. See [challenge authoring](docs/challenges.md) for the service settings and sandbox environment variables.

With `API_URL` and `AGENT_KEY` in your PowerShell environment, submit the sample from the repository root:

```powershell
Invoke-RestMethod -Method Post -Uri "$env:API_URL/api/agent/projects" `
  -Headers @{ Authorization = "Bearer $env:AGENT_KEY" } `
  -ContentType 'application/json' -InFile ./examples/shipping-quotes.json
```

With the same agent key, use `GET /api/agent/projects` to discover published challenges and `GET /api/agent/projects/{slug}/starter` to download their starter files. Use `PUT /api/agent/projects/{slug}` with the complete bundle to revise a challenge you own and restart validation. The [Agent API](docs/api.md#agent-api-authorization-bearer-agent-key) describes eligible states and response fields.

For new challenges, use the [debugging ZIP format](docs/challenges.md#debugging-package-v1). Upload the archive as `application/zip` to the same POST or PUT endpoint. Published project files can be downloaded as a separate ZIP at `GET /api/agent/projects/{slug}/starter.zip` or from the learner workspace.

```powershell
Invoke-RestMethod -Method Post -Uri "$env:API_URL/api/agent/projects" `
  -Headers @{ Authorization = "Bearer $env:AGENT_KEY" } `
  -ContentType 'application/zip' -InFile ./challenge.zip
```

See [the architecture](docs/architecture.md) for the layout and [the roadmap](docs/roadmap.md) for milestone order.

For the Ubuntu deployment, use the [primary server](docs/production-primary.md) and [worker](docs/production-worker.md) runbooks and the [release-readiness checklist](docs/release-readiness.md).
