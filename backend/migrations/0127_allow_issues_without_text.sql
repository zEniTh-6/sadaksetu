-- A report can be sent with a recording only. The text is added later.
ALTER TABLE issues MODIFY (description NULL);
