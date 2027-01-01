CREATE TABLE bookings (id bigserial PRIMARY KEY, flat_id int NOT NULL, from_day date NOT NULL, nights int NOT NULL);
INSERT INTO bookings (flat_id, from_day, nights)
  SELECT 1 + (i * 7919) % 30000, date '2033-08-20' + (i * 31) % 120, 1 + i % 6 FROM generate_series(1, 200000) i;
CREATE INDEX ON bookings (flat_id, from_day);
-- Очередь видео: задание ждёт, пока его никто не взял; взятое держит тот, кто отмечается.
CREATE TABLE video_jobs (
  id bigint PRIMARY KEY, flat_id int NOT NULL, seconds int NOT NULL, megabytes int NOT NULL, added_at timestamptz NOT NULL DEFAULT now(),
  owner text, seen_at timestamptz, attempts int NOT NULL DEFAULT 0, done_at timestamptz);
CREATE TABLE video_attempts (job_id bigint, attempt int, copy text, taken_at timestamptz DEFAULT now(), seen_at timestamptz DEFAULT now(), percent int DEFAULT 0);
CREATE VIEW video_waiting AS SELECT * FROM video_jobs WHERE done_at IS NULL AND (owner IS NULL OR seen_at < now() - interval '60 seconds');
ANALYZE;
