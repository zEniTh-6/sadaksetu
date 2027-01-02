-- The visit after which an Admin asked for this one.
ALTER TABLE site_inspections ADD (
  revisit_of NUMBER(12)
    CONSTRAINT site_insp_revisit_fk REFERENCES site_inspections (id)
);
