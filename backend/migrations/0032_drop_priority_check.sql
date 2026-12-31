-- The priorities get new names. None was ever saved with the old ones.
ALTER TABLE issues DROP CONSTRAINT issues_priority_ck;
