CREATE INDEX issue_flags_issue_ix ON issue_flags (issue_id);
-- One open flag of each type per issue, and any number of cleared ones.
CREATE UNIQUE INDEX issue_flags_open_ux ON issue_flags (
  CASE WHEN cleared_at IS NULL THEN issue_id END,
  CASE WHEN cleared_at IS NULL THEN flag_type END
);
