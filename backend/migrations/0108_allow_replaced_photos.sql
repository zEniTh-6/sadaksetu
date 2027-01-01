-- REPLACED is the earlier photo of a report after the citizen took a new one.
ALTER TABLE issue_photos ADD CONSTRAINT issue_photos_kind_ck CHECK (
  kind IN ('REPORT', 'REPLACED', 'INFO_ANSWER', 'PROGRESS', 'REPAIR', 'INSPECTION', 'FEEDBACK')
);
