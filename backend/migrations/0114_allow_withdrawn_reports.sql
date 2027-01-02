-- WITHDRAWN is by the citizen who sent the report.
ALTER TABLE issues ADD CONSTRAINT issues_closure_type_ck
  CHECK (closure_type IN ('REJECTED', 'DUPLICATE', 'WITHDRAWN'));
