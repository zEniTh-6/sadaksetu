-- What a flag about a job refers to. work_date is the day of a missed photo.
ALTER TABLE issue_flags ADD (
  assignment_id      NUMBER(12) CONSTRAINT issue_flags_assign_fk REFERENCES assignments (id),
  progress_update_id NUMBER(12) CONSTRAINT issue_flags_progress_fk REFERENCES progress_updates (id),
  submission_id      NUMBER(12) CONSTRAINT issue_flags_repair_fk REFERENCES repair_submissions (id),
  work_date          DATE
);
