-- The visit whose finding the decision is based on. It tells "partly repaired"
-- from "not repaired" when a repair is rejected.
ALTER TABLE repair_submissions ADD (
  decided_visit_id NUMBER(12) CONSTRAINT repair_subs_visit_fk REFERENCES site_inspections (id)
);
