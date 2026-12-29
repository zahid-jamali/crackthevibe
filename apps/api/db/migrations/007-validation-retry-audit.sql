ALTER TABLE audit_log DROP CONSTRAINT audit_log_action_check,
  ADD CONSTRAINT audit_log_action_check
    CHECK (action IN ('published', 'rejected', 'report_score_override', 'validation_retried'));
