ALTER TABLE issue_flags ADD (
  inspection_id NUMBER(12) CONSTRAINT issue_flags_inspect_fk REFERENCES site_inspections (id)
);
