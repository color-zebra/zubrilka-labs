-- Урок 2-6: число гостей в брони и индекс для утреннего списка уборки. Здесь — сразу итог, без перевода старых строк порциями.
ALTER TABLE bookings ADD COLUMN guests_count integer NOT NULL DEFAULT 1;
ALTER TABLE bookings ALTER COLUMN guests_count DROP DEFAULT;
CREATE INDEX bookings_check_out_idx ON bookings (check_out);
