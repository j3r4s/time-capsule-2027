-- People can sign up with just a password. Until an emailed link shows the address is theirs, `confirmed` is 0:
-- we send that account no emails about jars, and whoever does open a link sent to the address can take it over.
-- Every account from before this was made with such a link.
ALTER TABLE users ADD COLUMN confirmed INTEGER NOT NULL DEFAULT 1;
-- The release before this one doesn't know `confirmed`. If it ever runs again, a link must not sign anyone in to an account someone else made.
CREATE TRIGGER users_unconfirmed BEFORE UPDATE OF email ON users WHEN OLD.confirmed = 0 BEGIN SELECT RAISE(ABORT, 'unconfirmed account'); END;
