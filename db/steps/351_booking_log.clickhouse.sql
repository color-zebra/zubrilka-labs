-- Урок 3-5: сюда сервер отправляет брони и отмены. Номера события в таблице пока нет.
CREATE TABLE booking_log (
  kind LowCardinality(String),
  booking_id UInt32,
  apartment_id UInt32,
  check_in Date,
  nights UInt16,
  amount UInt32
)
ENGINE = MergeTree
ORDER BY booking_id;
