ALTER TABLE audit_log ADD (
  issue_id NUMBER(12) CONSTRAINT audit_log_issue_fk REFERENCES issues (id)
);
