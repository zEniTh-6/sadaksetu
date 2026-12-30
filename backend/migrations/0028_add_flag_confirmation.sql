-- A confirmed flag stays open: a person looked and agrees with it.
ALTER TABLE issue_flags ADD (
  confirmed_by   NUMBER(12) CONSTRAINT issue_flags_confirm_fk REFERENCES users (id),
  confirmed_at   TIMESTAMP WITH TIME ZONE,
  confirm_reason VARCHAR2(1000 CHAR)
);
