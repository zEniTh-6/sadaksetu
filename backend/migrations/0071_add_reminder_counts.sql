-- Only for a REMINDER, which sums up what is late for one person.
ALTER TABLE notifications ADD (
  overdue_count  NUMBER(6),
  visit_count    NUMBER(6),
  decision_count NUMBER(6)
);
