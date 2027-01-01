ALTER TABLE deadline_events ADD CONSTRAINT deadline_events_pause_ck CHECK (
  (event_type IN ('PAUSED', 'RESUMED') AND pause_cause IS NOT NULL)
  OR (event_type NOT IN ('PAUSED', 'RESUMED') AND pause_cause IS NULL)
);
