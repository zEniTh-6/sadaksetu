CREATE UNIQUE INDEX repair_subs_waiting_ux ON repair_submissions (
  CASE WHEN state = 'SUBMITTED' THEN issue_id END
);
