-- Why the clock stands still. Two pauses can overlap, and each one is ended on
-- its own.
ALTER TABLE deadline_events ADD (
  pause_cause VARCHAR2(10) CONSTRAINT deadline_events_cause_ck
              CHECK (pause_cause IN ('OFFICER', 'SUBMISSION'))
);
