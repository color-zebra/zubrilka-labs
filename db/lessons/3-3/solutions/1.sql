CREATE OR REPLACE TABLE apartment_events (
  at DateTime,
  kind LowCardinality(String),
  visitor UInt32,
  apartment_id UInt32,
  source LowCardinality(String)
)
ENGINE = MergeTree
ORDER BY (apartment_id, kind, at);

INSERT INTO apartment_events
SELECT at, kind, visitor, apartment_id, source
FROM events
WHERE apartment_id > 0;
