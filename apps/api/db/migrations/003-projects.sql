CREATE TABLE api_keys (
  id uuid PRIMARY KEY,
  kind text NOT NULL CHECK (kind IN ('agent', 'worker')),
  name text NOT NULL,
  token_hash text NOT NULL UNIQUE,
  revoked_at timestamptz
);

CREATE TABLE projects (
  id uuid PRIMARY KEY,
  agent_id uuid NOT NULL REFERENCES api_keys (id),
  slug text UNIQUE NOT NULL,
  title text NOT NULL,
  summary text NOT NULL,
  difficulty text NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
  runtime text NOT NULL CHECK (runtime = 'nodejs'),
  points integer NOT NULL CHECK (points BETWEEN 1 AND 10000),
  status text NOT NULL CHECK (status IN ('validating', 'pending_review', 'invalid', 'published', 'rejected')),
  content jsonb NOT NULL,
  review_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX projects_status_created_idx ON projects (status, created_at DESC, id DESC);

CREATE TABLE jobs (
  id uuid PRIMARY KEY,
  project_id uuid NOT NULL REFERENCES projects (id),
  kind text NOT NULL CHECK (kind IN ('check_original', 'check_solution')),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'running', 'done')),
  worker_id uuid REFERENCES api_keys (id),
  lease_until timestamptz,
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  validation_passed boolean,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, kind)
);
CREATE INDEX jobs_claim_idx ON jobs (created_at, id) WHERE status IN ('queued', 'running');

CREATE TABLE audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor text NOT NULL REFERENCES "user" (id),
  action text NOT NULL CHECK (action IN ('published', 'rejected')),
  target uuid NOT NULL REFERENCES projects (id),
  at timestamptz NOT NULL DEFAULT now()
);
