CREATE TABLE report_grades (
  submission_id uuid PRIMARY KEY REFERENCES submissions (id),
  user_id text NOT NULL REFERENCES "user" (id),
  project_id uuid NOT NULL REFERENCES projects (id),
  base_points integer NOT NULL CHECK (base_points BETWEEN 1 AND 10000),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued', 'grading', 'graded', 'error')),
  attempts integer NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  available_at timestamptz NOT NULL DEFAULT now(),
  lease_id uuid,
  lease_until timestamptz,
  score integer CHECK (score BETWEEN 0 AND 100),
  bonus_points integer GENERATED ALWAYS AS (COALESCE(base_points * score / 200, 0)) STORED,
  UNIQUE (user_id, project_id),
  CHECK ((status = 'graded') = (score IS NOT NULL)),
  CHECK ((status = 'grading') = (lease_id IS NOT NULL AND lease_until IS NOT NULL))
);
CREATE INDEX report_grades_claim_idx ON report_grades (available_at, submission_id)
  WHERE status IN ('queued', 'grading');
CREATE INDEX report_grades_project_idx ON report_grades (project_id, submission_id);

INSERT INTO report_grades (submission_id, user_id, project_id, base_points)
SELECT DISTINCT ON (user_id, project_id) id, user_id, project_id, points
FROM submissions WHERE status = 'passed' AND points > 0 AND NULLIF(btrim(report), '') IS NOT NULL
ORDER BY user_id, project_id, finished_at NULLS LAST, created_at, id;

ALTER TABLE audit_log DROP CONSTRAINT audit_log_action_check,
  ADD COLUMN submission_id uuid REFERENCES submissions (id),
  ADD COLUMN details jsonb,
  ADD CHECK (action IN ('published', 'rejected', 'report_score_override')),
  ADD CHECK ((action = 'report_score_override') = (submission_id IS NOT NULL AND details IS NOT NULL));
