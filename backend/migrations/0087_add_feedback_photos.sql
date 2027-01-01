-- Only photos that an Officer marked safe to publish are public. Nothing sets
-- is_public yet.
ALTER TABLE issue_photos ADD (
  feedback_answer_id NUMBER(12) CONSTRAINT issue_photos_feedback_fk REFERENCES feedback_answers (id),
  is_public          NUMBER(1) DEFAULT 0 NOT NULL CONSTRAINT issue_photos_public_ck CHECK (is_public IN (0, 1)),
  CONSTRAINT issue_photos_kind_ck CHECK (
    kind IN ('REPORT', 'INFO_ANSWER', 'PROGRESS', 'REPAIR', 'INSPECTION', 'FEEDBACK')
  )
);
