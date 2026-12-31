ALTER TABLE issue_photos ADD (
  progress_update_id NUMBER(12) CONSTRAINT issue_photos_progress_fk REFERENCES progress_updates (id),
  submission_id      NUMBER(12) CONSTRAINT issue_photos_repair_fk REFERENCES repair_submissions (id)
);
