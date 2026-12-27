# VibeBreak

VibeBreak is a platform for practising debugging across whole AI-generated codebases.

- `AGENTS.md`: rules Codex reads first
- `.agents/skills/`: task-specific skills
- `docs/`: product and technical specification
- `.env.example`: primary server environment variable names from `docs/deployment.md`

## Local setup

Use a current Node.js 22 LTS release (22.13 or newer), npm, and PostgreSQL. Run `npm ci` at the repository root. Copy `.env.example` to `.env.local` and configure these values for the local app:

- `DATABASE_URL` points to a local development database you created for VibeBreak.
- `APP_URL=http://127.0.0.1:5173` lets the API verify the browser origin and the website link to the app.
- `AUTH_SECRET` needs at least 32 characters of randomly generated secret material. Generate it locally with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`.
- `WEBSITE_URL=http://127.0.0.1:3000` enables canonical URLs and the sitemap for local preview. Set the real public website origin for the production build.

Run `npm run db:migrate`. Start each development server in a separate terminal:

| Command | Location |
| --- | --- |
| `npm run dev:website` | Next.js public website at `http://127.0.0.1:3000` |
| `npm run dev:app` | React account app at `http://127.0.0.1:5173` |
| `npm run dev:api` | Node.js API at `http://127.0.0.1:4000`, proxied by Vite |

Run `npm run lint`, `npm test`, and `npm run build` at the root. Set `TEST_DATABASE_URL` to a dedicated PostgreSQL test database for the auth integration suite. The suite creates and removes its own schema. CI requires the database suite and runs secret and dependency scans.

See [the architecture](docs/architecture.md) for the layout and [the roadmap](docs/roadmap.md) for milestone order.
