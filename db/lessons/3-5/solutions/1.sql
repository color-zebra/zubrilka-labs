CREATE OR REPLACE TABLE booking_log (
  event_id UInt64,
  kind LowCardinality(String),
  booking_id UInt32,
  apartment_id UInt32,
  check_in Date,
  nights UInt16,
  amount UInt32
)
ENGINE = ReplacingMergeTree
ORDER BY event_id;
