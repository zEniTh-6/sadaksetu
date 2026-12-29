CREATE INDEX issues_location_ix ON issues (latitude, longitude);
CREATE INDEX issues_status_ix ON issues (status, created_at);
CREATE INDEX issues_reporter_ix ON issues (reporter_id, created_at);
