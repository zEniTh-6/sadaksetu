-- Issues that were resolved before citizens could answer.
INSERT INTO feedback (issue_id, user_id, repair_round, created_at)
SELECT p.issue_id, p.user_id, i.repair_round, i.resolved_at
FROM (SELECT id AS issue_id, reporter_id AS user_id FROM issues
      UNION
      SELECT issue_id, user_id FROM issue_supports) p
JOIN issues i ON i.id = p.issue_id
WHERE i.status = 'RESOLVED' AND i.feedback_until IS NOT NULL;
