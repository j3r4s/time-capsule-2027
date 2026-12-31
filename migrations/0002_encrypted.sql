-- Everything people write is now ciphertext made in their browser, and joining needs approval.
-- Readable rows from 0001 cannot be converted by the server, so those tables are replaced.
DROP TABLE entries;
DROP TABLE capsules;
CREATE TABLE capsules (
  id TEXT PRIMARY KEY,
  data TEXT NOT NULL,
  owner_hash TEXT NOT NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  lock_at INTEGER NOT NULL,
  open_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX capsules_user ON capsules (user_id);
CREATE TABLE entries (
  id TEXT PRIMARY KEY,
  capsule_id TEXT NOT NULL REFERENCES capsules(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  answers TEXT NOT NULL,
  token_hash TEXT NOT NULL,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  approved INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL
);
CREATE INDEX entries_capsule ON entries (capsule_id, approved);
CREATE INDEX entries_user ON entries (user_id);
-- Set only if the time lock service fails: the author's own copy, shared again after opening day.
ALTER TABLE entries ADD COLUMN released TEXT;
CREATE INDEX capsules_open ON capsules (open_at);
-- The public value that unlocks every jar opening at the same moment. Kept so old jars stay readable.
CREATE TABLE beacons (round INTEGER PRIMARY KEY, signature TEXT NOT NULL);
-- Jars can open on different days, so opening emails are tracked per jar.
CREATE TABLE reminders (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  capsule_id TEXT NOT NULL REFERENCES capsules(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, capsule_id)
);
-- Daily totals only. No visitor, address, jar or account is recorded.
CREATE TABLE stats (
  day TEXT NOT NULL, kind TEXT NOT NULL, step TEXT NOT NULL, source TEXT NOT NULL, device TEXT NOT NULL,
  n INTEGER NOT NULL, PRIMARY KEY (day, kind, step, source, device)
);
