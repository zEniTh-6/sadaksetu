-- What other citizens get: a smaller copy without the hidden data of the phone.
-- It is there only while is_public is 1.
ALTER TABLE issue_photos ADD (public_copy BLOB);
