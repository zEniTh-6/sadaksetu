-- The same rule as before: a visit that ended after an Admin had asked for one
-- belongs to the latest request.
UPDATE site_inspections v SET revisit_of = (
  SELECT MAX(q.id) KEEP (DENSE_RANK LAST ORDER BY q.revisit_asked_at)
  FROM site_inspections q
  WHERE q.submission_id = v.submission_id AND q.id <> v.id
    AND q.revisit_asked_at < v.finished_at
)
WHERE v.submission_id IS NOT NULL AND v.finished_at IS NOT NULL;
