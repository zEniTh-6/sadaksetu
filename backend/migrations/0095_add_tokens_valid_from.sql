-- Access tokens that were given out up to this time are refused.
ALTER TABLE users ADD (tokens_valid_from TIMESTAMP WITH TIME ZONE);
