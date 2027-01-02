-- When the contractor pressed "Start work", by the phone's clock, and what that
-- clock said when it was sent. started_at stays the official start.
ALTER TABLE assignments ADD (
  phone_started_at TIMESTAMP WITH TIME ZONE,
  phone_clock_at   TIMESTAMP WITH TIME ZONE
);
