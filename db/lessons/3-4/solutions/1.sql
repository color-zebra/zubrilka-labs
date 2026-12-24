ALTER TABLE apartments
ADD COLUMN search tsvector
GENERATED ALWAYS AS (
  setweight(to_tsvector('russian', title), 'A') ||
  setweight(to_tsvector('russian',
    coalesce(description, '')), 'B') ||
  setweight(to_tsvector('russian', address), 'C')
) STORED;

CREATE INDEX ON apartments USING gin (search);
