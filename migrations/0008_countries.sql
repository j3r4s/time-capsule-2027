-- One running total per country, with no date or insertion order.
CREATE TABLE countries (country TEXT PRIMARY KEY, n INTEGER NOT NULL) WITHOUT ROWID;

-- The list published on the start page and the UTC day it was made.
CREATE TABLE world (id INTEGER PRIMARY KEY CHECK (id = 1), countries TEXT NOT NULL, day TEXT NOT NULL);
