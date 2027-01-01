-- The city someone added for their group, encrypted in their browser. Empty for everyone who didn't.
ALTER TABLE entries ADD COLUMN place TEXT;
