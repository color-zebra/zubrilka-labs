CREATE EXTENSION IF NOT EXISTS pg_trgm;

DROP TABLE IF EXISTS words;

CREATE TABLE words AS
SELECT word
FROM ts_stat($$
  SELECT to_tsvector('simple',
    coalesce(description, ''))
  FROM apartments
$$);
