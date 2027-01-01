-- An Admin who cannot decide on a finding asks for another visit.
ALTER TABLE site_inspections ADD (
  revisit_reason   VARCHAR2(1000 CHAR),
  revisit_asked_by NUMBER(12) CONSTRAINT site_insp_asked_by_fk REFERENCES users (id),
  revisit_asked_at TIMESTAMP WITH TIME ZONE,
  CONSTRAINT site_insp_revisit_ck CHECK (
    (revisit_reason IS NULL AND revisit_asked_by IS NULL AND revisit_asked_at IS NULL)
    OR (revisit_reason IS NOT NULL AND revisit_asked_by IS NOT NULL
        AND revisit_asked_at IS NOT NULL AND finished_at IS NOT NULL)
  )
);
