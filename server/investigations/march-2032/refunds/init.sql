-- Отменённые поездки, возвраты денег и таблица заданий. Числа считаются из номера строки, база каждый раз одинаковая.
CREATE TABLE bookings (id integer PRIMARY KEY, guest_name text NOT NULL, price integer NOT NULL, payment text NOT NULL UNIQUE, state text NOT NULL DEFAULT 'paid');
INSERT INTO bookings SELECT 1551000 + n, 'Гость ' || n, 2400 + abs(hashint4(n)) % 290 * 100, 'pay-' || 7300000 + n * 17, 'paid' FROM generate_series(1, 6000) AS n;
CREATE TABLE refunds (
  id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY, booking_id integer NOT NULL UNIQUE REFERENCES bookings (id), amount integer NOT NULL,
  status text NOT NULL DEFAULT 'returning' CHECK (status IN ('returning', 'returned')), created_at timestamptz NOT NULL DEFAULT now()
);
SELECT setval(pg_get_serial_sequence('refunds', 'id'), 48211);

-- Очередь к чужому сервису: когда можно обратиться следующему. Одна строка на всех исполнителей.
CREATE TABLE limits (name text PRIMARY KEY, next_at timestamptz NOT NULL DEFAULT now());
INSERT INTO limits (name) VALUES ('bank');

CREATE TABLE jobs (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, kind text NOT NULL, payload jsonb NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
  state text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'done', 'review')), tries integer NOT NULL DEFAULT 0,
  taken_until timestamptz, take_no integer NOT NULL DEFAULT 0, not_before timestamptz NOT NULL DEFAULT now(), last_error text, done_at timestamptz
);
CREATE INDEX jobs_waiting_idx ON jobs (tries, id) WHERE state = 'waiting';
SELECT setval(pg_get_serial_sequence('jobs', 'id'), 2231870);
VACUUM ANALYZE;
