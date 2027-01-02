-- Reports from before the AI service existed. Their AI_CHECK did nothing.
UPDATE jobs SET max_attempts = 20 WHERE job_type = 'AI_CHECK' AND state = 'QUEUED';
INSERT INTO jobs (job_type, entity_id, state, attempts, max_attempts, run_at, created_at)
SELECT 'AI_CHECK', p.id, 'QUEUED', 0, 20,
       SYSTIMESTAMP AT TIME ZONE 'UTC', SYSTIMESTAMP AT TIME ZONE 'UTC'
FROM issue_photos p
WHERE p.kind = 'REPORT'
  AND EXISTS (SELECT 1 FROM issue_flags f
              WHERE f.issue_id = p.issue_id AND f.flag_type = 'VALIDATION_PENDING'
                AND f.cleared_at IS NULL)
  AND NOT EXISTS (SELECT 1 FROM jobs j
                  WHERE j.job_type = 'AI_CHECK' AND j.entity_id = p.id
                    AND j.state IN ('QUEUED', 'RUNNING'));
INSERT INTO jobs (job_type, entity_id, state, attempts, max_attempts, run_at, created_at)
SELECT 'COMPARE_TEXTS', i.id, 'QUEUED', 0, 20,
       SYSTIMESTAMP AT TIME ZONE 'UTC', SYSTIMESTAMP AT TIME ZONE 'UTC'
FROM issues i
WHERE i.status <> 'RESOLVED' AND i.closure_type IS NULL;
