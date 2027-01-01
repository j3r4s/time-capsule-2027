-- Which of the eight paper colors a slip has. Says nothing about the person or the answers.
ALTER TABLE entries ADD COLUMN color INTEGER NOT NULL DEFAULT 0;
-- Papers already in a jar get different colors, in an order that differs between jars.
UPDATE entries SET color = (picked.n * 3 + unicode(entries.capsule_id)) % 8
  FROM (SELECT id, row_number() OVER (PARTITION BY capsule_id ORDER BY random()) AS n FROM entries) AS picked WHERE picked.id = entries.id;
-- The keys to someone's jars, encrypted in their browser with their jar password. The server cannot read them.
CREATE TABLE vaults (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  salt TEXT NOT NULL,
  data TEXT NOT NULL,
  version INTEGER NOT NULL
);
