CREATE INDEX issue_photos_issue_ix ON issue_photos (issue_id, kind);
CREATE INDEX issue_photos_sha_ix ON issue_photos (sha256);
