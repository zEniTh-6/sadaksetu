-- Only for the message about jobs that were handed over.
ALTER TABLE notifications ADD (job_count NUMBER(6));
