-- The password also signs people in. The browser turns it into two separate values: one opens `wrapped` and never leaves
-- the browser, the other proves the password to the server, which keeps only a hash of it in `login`.
-- `wrapped` is the key to `data`, encrypted with the first one. Older rows have none, and their `data` opens with the password directly.
ALTER TABLE vaults ADD COLUMN wrapped TEXT;
ALTER TABLE vaults ADD COLUMN login TEXT;
-- Wrong passwords since `tries_at`, so nobody can keep guessing.
ALTER TABLE vaults ADD COLUMN tries INTEGER NOT NULL DEFAULT 0;
ALTER TABLE vaults ADD COLUMN tries_at INTEGER NOT NULL DEFAULT 0;
-- `wrapped` is the same key again, encrypted with one that only this passkey can make.
CREATE TABLE passkeys (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  public_key TEXT NOT NULL,
  counter INTEGER NOT NULL,
  wrapped TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX passkeys_user ON passkeys (user_id);
-- Random values a passkey has to sign. Each works once, for a few minutes. Without a user it is for signing in.
CREATE TABLE challenges (
  challenge TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
-- Made once by the database itself and never replaced. Addresses without a password get a made-up salt from it.
CREATE TABLE secrets (name TEXT PRIMARY KEY, value TEXT NOT NULL);
INSERT INTO secrets (name, value) VALUES ('salt', hex(randomblob(32)));
-- The release before this one doesn't know `wrapped`. If it ever runs again, it must not reset an account it can't read.
CREATE TRIGGER vaults_newer BEFORE UPDATE OF salt ON vaults WHEN OLD.wrapped IS NOT NULL AND NEW.salt IS NOT OLD.salt AND NEW.wrapped IS OLD.wrapped BEGIN SELECT RAISE(ABORT, 'newer account'); END;
