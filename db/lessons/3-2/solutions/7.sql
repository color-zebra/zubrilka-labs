ALTER TABLE apartments
ADD COLUMN details jsonb NOT NULL DEFAULT '{}';

UPDATE apartments
SET details = '{"pier": true, "boat": true}'
WHERE id = 4;

UPDATE apartments
SET details = '{"boat": true, "beds": 2}'
WHERE id = 8;

CREATE INDEX ON apartments USING gin (details);
