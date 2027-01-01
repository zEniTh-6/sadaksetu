-- As before, and now also one for each visit of an Officer.
CREATE UNIQUE INDEX issue_flags_open_ux ON issue_flags (
  CASE WHEN cleared_at IS NULL THEN issue_id END,
  CASE WHEN cleared_at IS NULL THEN flag_type END,
  CASE WHEN cleared_at IS NULL THEN assignment_id END,
  CASE WHEN cleared_at IS NULL THEN progress_update_id END,
  CASE WHEN cleared_at IS NULL THEN submission_id END,
  CASE WHEN cleared_at IS NULL THEN inspection_id END,
  CASE WHEN cleared_at IS NULL THEN work_date END
);
