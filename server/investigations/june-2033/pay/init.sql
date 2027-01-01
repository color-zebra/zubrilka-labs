-- Квартиры, брони, платежи и дела поддержки. Деньги — целые копейки. Числа считаются из номера строки, база каждый раз одинаковая.
CREATE TABLE flats (id integer PRIMARY KEY, title text NOT NULL, price bigint NOT NULL);
INSERT INTO flats SELECT n, 'Квартира ' || n, (26 + abs(hashint4(n)) % 42) * 10000 FROM generate_series(1, 4000) AS n;
CREATE TABLE bookings (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, flat_id integer NOT NULL REFERENCES flats (id), guest text NOT NULL,
  day date NOT NULL, nights integer NOT NULL, total bigint NOT NULL,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'confirmed', 'cancelled')), created_at timestamptz NOT NULL DEFAULT now()
);
SELECT setval(pg_get_serial_sequence('bookings', 'id'), 2319640);
-- Что происходило с бронью: эту историю видит поддержка.
CREATE TABLE booking_history (booking_id integer NOT NULL, at timestamptz NOT NULL DEFAULT now(), who text NOT NULL, what text NOT NULL);
CREATE SEQUENCE payment_numbers START 61804;
CREATE TABLE payments (
  id text PRIMARY KEY, booking_id integer NOT NULL REFERENCES bookings (id), amount bigint NOT NULL,
  status text NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting', 'succeeded', 'failed')), service_id text, page text,
  created_at timestamptz NOT NULL DEFAULT now(), paid_at timestamptz
);
CREATE INDEX ON payments (booking_id);
CREATE TABLE payment_events (id text PRIMARY KEY, body jsonb NOT NULL, received_at timestamptz NOT NULL DEFAULT now());
-- Дела поддержки: программа сама не разберётся. На один платёж и одну причину — одно дело.
CREATE TABLE cases (payment_id text NOT NULL, reason text NOT NULL, ours bigint, theirs bigint, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (payment_id, reason));
VACUUM ANALYZE;
