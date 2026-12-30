CREATE TABLE workspace_previews (
  id uuid PRIMARY KEY,
  user_id text NOT NULL UNIQUE REFERENCES "user" (id) ON DELETE CASCADE,
  project_id uuid NOT NULL REFERENCES projects (id),
  files jsonb NOT NULL CHECK (jsonb_typeof(files) = 'array'),
  expires_at timestamptz NOT NULL
);
CREATE INDEX workspace_previews_expiry_idx ON workspace_previews (expires_at);

CREATE TABLE project_comments (
  id uuid PRIMARY KEY,
  project_id uuid NOT NULL REFERENCES projects (id),
  user_id text NOT NULL REFERENCES "user" (id),
  body text NOT NULL CHECK (char_length(body) BETWEEN 1 AND 1500),
  created_at timestamptz NOT NULL DEFAULT now(),
  hidden_at timestamptz
);
CREATE INDEX project_comments_feed_idx ON project_comments (project_id, created_at DESC, id DESC) WHERE hidden_at IS NULL;
CREATE INDEX project_comments_moderation_idx ON project_comments (created_at DESC, id DESC);

ALTER TABLE audit_log DROP CONSTRAINT audit_log_action_check,
  ADD CONSTRAINT audit_log_action_check CHECK (
    action IN ('published', 'rejected', 'report_score_override', 'validation_retried', 'comment_hidden')
  );
