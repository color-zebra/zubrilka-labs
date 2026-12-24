-- Урок 3-5: поиск уже построен, это делают в уроке 3-4.
CREATE EXTENSION pg_trgm;

ALTER TABLE apartments
ADD COLUMN search tsvector
GENERATED ALWAYS AS (
  setweight(to_tsvector('russian', title), 'A') ||
  setweight(to_tsvector('russian', coalesce(description, '')), 'B') ||
  setweight(to_tsvector('russian', address), 'C')
) STORED;

CREATE INDEX ON apartments USING gin (search);

CREATE TABLE words AS
SELECT word FROM ts_stat($$ SELECT to_tsvector('simple', coalesce(description, '')) FROM apartments $$);
