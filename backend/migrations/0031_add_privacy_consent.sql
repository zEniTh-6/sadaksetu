-- Empty for staff accounts and for citizens who registered before the notice.
ALTER TABLE users ADD (
  privacy_accepted_at    TIMESTAMP WITH TIME ZONE,
  privacy_notice_version VARCHAR2(20),
  CONSTRAINT users_privacy_ck CHECK (
    (privacy_accepted_at IS NULL AND privacy_notice_version IS NULL)
    OR (privacy_accepted_at IS NOT NULL AND privacy_notice_version IS NOT NULL)
  )
);
