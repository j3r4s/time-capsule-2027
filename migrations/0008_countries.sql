-- How many people added predictions from each country, per day. Nothing about who they are or which jar it was.
CREATE TABLE countries (day TEXT NOT NULL, country TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (day, country));
