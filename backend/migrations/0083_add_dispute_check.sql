ALTER TABLE site_inspections ADD CONSTRAINT site_insp_type_ck CHECK (
  inspection_type IN ('REPORT_CHECK', 'REPAIR_VERIFY', 'DISPUTE_CHECK')
);
