CREATE UNIQUE INDEX reinspections_open_ux ON reinspections (
  CASE WHEN finished_at IS NULL AND cancelled_at IS NULL THEN dispute_id END
);
