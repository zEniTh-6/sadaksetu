ALTER TABLE site_inspections ADD (
  site_check_id NUMBER(12) CONSTRAINT site_insp_check_fk REFERENCES site_checks (id),
  problem_size  VARCHAR2(6) CONSTRAINT site_insp_size_ck CHECK (problem_size IN ('SMALL', 'MEDIUM', 'LARGE')),
  CONSTRAINT site_insp_check_ck CHECK (
    (inspection_type = 'REPORT_CHECK' AND site_check_id IS NOT NULL)
    OR (inspection_type <> 'REPORT_CHECK' AND site_check_id IS NULL)
  ),
  CONSTRAINT site_insp_finding_ck CHECK (
    finding IS NULL
    OR (inspection_type = 'REPORT_CHECK' AND finding IN ('CONFIRMED', 'NOT_FOUND'))
    OR (inspection_type <> 'REPORT_CHECK' AND finding IN ('REPAIRED', 'PARTLY_REPAIRED', 'NOT_REPAIRED'))
  )
);
