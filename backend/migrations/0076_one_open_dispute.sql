CREATE UNIQUE INDEX disputes_open_ux ON disputes (
  CASE WHEN decided_at IS NULL THEN issue_id END
);
