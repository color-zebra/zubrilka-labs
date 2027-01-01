-- Квартиры, занятые даты и сообщения партнёрам. Числа считаются из номера строки, база каждый раз одинаковая.
CREATE TABLE apartments (id integer PRIMARY KEY, price integer NOT NULL, min_nights integer NOT NULL DEFAULT 1);
INSERT INTO apartments SELECT n, 2600 + abs(hashint4(n)) % 42 * 100 FROM generate_series(1, 30000) AS n;
UPDATE apartments SET price = 5000 WHERE id = 2417;
CREATE TABLE bookings (id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, apartment integer NOT NULL REFERENCES apartments (id), day date NOT NULL, nights integer NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
INSERT INTO bookings (apartment, day, nights, created_at)
SELECT 1 + abs(hashint4(n)) % 30000, date '2033-06-10' + abs(hashint4(n + 1)) % 70, 1 + abs(hashint4(n + 2)) % 5, timestamptz '2033-06-01 12:00+03' FROM generate_series(1, 45000) AS n;
DELETE FROM bookings WHERE apartment = 2417;
CREATE INDEX ON bookings (apartment);
SELECT setval(pg_get_serial_sequence('bookings', 'id'), 2331480);
-- История квартиры: что и когда меняли.
CREATE TABLE changes (apartment integer NOT NULL, at timestamptz NOT NULL DEFAULT now(), who text NOT NULL, what text NOT NULL);
-- Сообщения партнёрам: «эта квартира изменилась», по одному на каждого. Пишутся вместе с переменой, отправляет их отдельная программа.
CREATE SEQUENCE message_numbers START 918204;
CREATE TABLE messages (
  id text PRIMARY KEY DEFAULT 'msg_' || nextval('message_numbers'), partner text NOT NULL, apartment integer NOT NULL,
  state text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'sent')), created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  tries integer NOT NULL DEFAULT 0, not_before timestamptz NOT NULL DEFAULT now(), sent_at timestamptz
);
CREATE INDEX ON messages (not_before) WHERE state = 'waiting';
VACUUM ANALYZE;
