-- Which of the four special papers whoever runs the site has chosen. Empty means a different one in each jar.
-- Only ever used for the account in OWNER_EMAIL.
ALTER TABLE users ADD COLUMN paper INTEGER;
-- Saved to an account later, instead of made while signed in. Anyone can send someone a link that leads to this,
-- so it doesn't prove who wrote it, and these never get the special paper.
ALTER TABLE capsules ADD COLUMN claimed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE entries ADD COLUMN claimed INTEGER NOT NULL DEFAULT 0;
-- Nobody wrote down how the jars and papers from before this got to their account, so all of them count as claimed.
UPDATE capsules SET claimed = 1 WHERE user_id IS NOT NULL;
UPDATE entries SET claimed = 1 WHERE user_id IS NOT NULL;
-- The release before this one doesn't know `claimed`. If it ever runs again, what it claims is still marked.
CREATE TRIGGER capsules_claimed AFTER UPDATE OF user_id ON capsules WHEN OLD.user_id IS NULL AND NEW.user_id IS NOT NULL AND NEW.claimed = 0 BEGIN UPDATE capsules SET claimed = 1 WHERE id = NEW.id; END;
CREATE TRIGGER entries_claimed AFTER UPDATE OF user_id ON entries WHEN OLD.user_id IS NULL AND NEW.user_id IS NOT NULL AND NEW.claimed = 0 BEGIN UPDATE entries SET claimed = 1 WHERE id = NEW.id; END;
