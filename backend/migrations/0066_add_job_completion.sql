-- When the approved repair was submitted, and whether that was in time. The
-- wait for the Officer does not count.
ALTER TABLE assignments ADD (
  completed_at TIMESTAMP WITH TIME ZONE,
  is_on_time   NUMBER(1) CONSTRAINT assignments_on_time_ck CHECK (is_on_time IN (0, 1)),
  CONSTRAINT assignments_completed_ck CHECK (
    (completed_at IS NULL AND is_on_time IS NULL)
    OR (completed_at IS NOT NULL AND is_on_time IS NOT NULL AND ended_at IS NOT NULL)
  )
);
