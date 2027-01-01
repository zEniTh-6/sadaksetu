-- The Officer who is responsible now. assigned_by stays as it was.
ALTER TABLE assignments ADD (
  officer_id NUMBER(12)
             CONSTRAINT assignments_officer_fk REFERENCES users (id)
);
