-- Уроки 4-1 … 4-7: ночная копия броней из Postgres. Здесь — брони до 10 сентября 2029 года, такие, как они есть в базе;
-- следующие полгода добавят шаги 410–480. Устройство — то же, что в таблице events.
CREATE TABLE bookings (
  id UInt32,
  created_at DateTime,
  guest_id UInt32,
  company_id UInt32,
  device LowCardinality(String),
  apartment_id UInt32,
  check_in Date,
  nights UInt16,
  price UInt32,
  amount UInt32,
  status LowCardinality(String),
  cancelled_at Nullable(DateTime),
  is_test UInt8
)
ENGINE = MergeTree
ORDER BY id;

INSERT INTO bookings
SELECT b.id, toDateTime(b.created_at), b.guest_id, 0, if(intDiv(sipHash64(b.id, 1), 100) % 100 < 42, 'телефон', 'компьютер'),
  b.apartment_id, b.check_in, dateDiff('day', b.check_in, b.check_out) AS stay, b.price_per_night, stay * b.price_per_night, b.status, NULL, 0
FROM postgresql('postgres:5432', '{{db}}', 'bookings', 'student', 'student') AS b;
