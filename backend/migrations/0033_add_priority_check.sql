ALTER TABLE issues ADD CONSTRAINT issues_priority_ck
  CHECK (priority IN ('HIGH', 'NORMAL', 'LOW'));
