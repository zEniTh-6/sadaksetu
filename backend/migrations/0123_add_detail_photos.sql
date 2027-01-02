ALTER TABLE issue_photos ADD (
  added_detail_id NUMBER(12) CONSTRAINT issue_photos_detail_fk REFERENCES added_details (id)
);
