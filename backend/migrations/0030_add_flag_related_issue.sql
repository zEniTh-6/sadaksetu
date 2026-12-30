-- The issue that the reason is about, such as the one with the same photo.
ALTER TABLE issue_flags ADD (
  related_issue_id NUMBER(12) CONSTRAINT issue_flags_related_fk REFERENCES issues (id)
);
