-- From now on a decision closes this flag. These are left from before.
UPDATE issue_flags
SET cleared_source = 'SYSTEM', clear_reason = 'The repair was already decided',
    cleared_at = SYSTIMESTAMP AT TIME ZONE 'UTC'
WHERE flag_type = 'REPAIR_MISMATCH' AND cleared_at IS NULL
  AND submission_id IN (SELECT id FROM repair_submissions WHERE state <> 'SUBMITTED');
