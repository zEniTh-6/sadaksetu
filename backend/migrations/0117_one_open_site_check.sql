CREATE UNIQUE INDEX site_checks_open_ux ON site_checks (
  CASE WHEN finished_at IS NULL AND cancelled_at IS NULL THEN issue_id END
);
