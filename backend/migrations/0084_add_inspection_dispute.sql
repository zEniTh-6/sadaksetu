ALTER TABLE site_inspections ADD (
  reinspection_id NUMBER(12) CONSTRAINT site_insp_reinspect_fk REFERENCES reinspections (id),
  CONSTRAINT site_insp_reinspect_ck CHECK (
    (inspection_type = 'DISPUTE_CHECK' AND reinspection_id IS NOT NULL)
    OR (inspection_type <> 'DISPUTE_CHECK' AND reinspection_id IS NULL)
  )
);
