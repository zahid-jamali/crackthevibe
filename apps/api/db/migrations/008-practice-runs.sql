CREATE TABLE practice_runs (
  id uuid PRIMARY KEY,
  user_id text NOT NULL UNIQUE REFERENCES "user" (id),
  project_id uuid NOT NULL REFERENCES projects (id),
  worker_id uuid REFERENCES api_keys (id),
  status text NOT NULL CHECK (status IN ('queued', 'running', 'finished', 'error')),
  files jsonb,
  request jsonb,
  result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL
);

CREATE INDEX practice_runs_queue_idx ON practice_runs (created_at, id) WHERE status = 'queued';
CREATE INDEX practice_runs_expiry_idx ON practice_runs (expires_at) WHERE status IN ('queued', 'running');
