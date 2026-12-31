CREATE UNIQUE INDEX assignments_open_ux ON assignments (
  CASE WHEN ended_at IS NULL THEN issue_id END
);
