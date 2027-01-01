ALTER TABLE issue_photos ADD (
  inspection_id NUMBER(12) CONSTRAINT issue_photos_inspect_fk REFERENCES site_inspections (id)
);
