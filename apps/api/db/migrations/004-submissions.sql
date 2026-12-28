CREATE TABLE submissions (
  id uuid PRIMARY KEY,
  user_id text NOT NULL REFERENCES "user" (id),
  project_id uuid NOT NULL REFERENCES projects (id),
  files jsonb NOT NULL,
  report text,
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'passed', 'failed', 'error')),
  checks jsonb NOT NULL DEFAULT '[]',
  points integer NOT NULL DEFAULT 0 CHECK (points >= 0 AND (status = 'passed' OR points = 0)),
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  UNIQUE (id, project_id)
);
CREATE UNIQUE INDEX submissions_one_active_per_user ON submissions (user_id) WHERE status = 'queued';
CREATE INDEX submissions_user_project_created_idx ON submissions (user_id, project_id, created_at DESC, id DESC);
CREATE INDEX submissions_passed_idx ON submissions (user_id, project_id, points DESC) WHERE status = 'passed';

ALTER TABLE jobs
  DROP CONSTRAINT jobs_kind_check,
  DROP CONSTRAINT jobs_project_id_kind_key,
  ADD COLUMN submission_id uuid UNIQUE,
  ADD FOREIGN KEY (submission_id, project_id) REFERENCES submissions (id, project_id),
  ADD CHECK (
    (kind IN ('check_original', 'check_solution') AND submission_id IS NULL)
    OR (kind = 'submission' AND submission_id IS NOT NULL)
  );

CREATE UNIQUE INDEX jobs_validation_kind_idx ON jobs (project_id, kind) WHERE submission_id IS NULL;
