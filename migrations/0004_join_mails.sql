-- Requests to join up to this time were covered by an email to the person who made the jar.
ALTER TABLE users ADD COLUMN asked_until INTEGER NOT NULL DEFAULT 0;
-- When such emails went out, for the daily limit of the whole site. Holds no person, so deleting an account does not reset it. Kept for a day.
CREATE TABLE join_mails (id INTEGER PRIMARY KEY, at INTEGER NOT NULL);
