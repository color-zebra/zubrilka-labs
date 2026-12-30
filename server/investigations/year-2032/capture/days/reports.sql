-- Добавка к init.sql для дней, когда «Ключ» рассылает отчёты: финансовый директор, администраторы, последние дни апреля и расписания.
UPDATE people SET role = 'director' WHERE id IN (3194, 3412, 3455);
UPDATE people SET role = 'admin' WHERE id IN (3012, 3402, 3440);

-- 29 и 30 апреля: тот же поток, что в init.sql.
INSERT INTO trips (company_id, traveler_id, department_id, city, check_in, check_out, total, ordered_at, status)
SELECT p.company_id, p.id, d.department_id, (ARRAY['Казань', 'Самара', 'Тверь', 'Псков', 'Калининград', 'Екатеринбург'])[1 + abs(hashint4(n + 1)) % 6],
       ordered::date + 3 + abs(hashint4(n + 2)) % 18, ordered::date + 4 + abs(hashint4(n + 2)) % 18 + abs(hashint4(n + 3)) % 4,
       (1 + abs(hashint4(n + 3)) % 4) * (3800 + abs(hashint4(n + 4)) % 90 * 100), ordered, 'waiting'
FROM (
  SELECT n, day + interval '9 hours' + abs(hashint4(n)) % 32400 * interval '1 second' AS ordered
  FROM generate_series(timestamptz '2032-04-29 00:00+03', '2032-04-30 00:00+03', '1 day') AS day, generate_series(1, 14) AS slot,
       LATERAL (SELECT (extract(epoch FROM day)::bigint / 86400 * 100 + slot)::integer AS n) AS numbers
) AS plan
JOIN people AS p ON p.id = 3001 + abs(hashint4(n + 6)) % 489
JOIN people_departments AS d ON d.person_id = p.id
ORDER BY ordered;
-- К первому мая решили почти всё: ждут только несколько пятничных.
UPDATE trips SET status = 'approved' WHERE status = 'waiting' AND NOT (ordered_at > '2032-04-30 12:00+03' AND abs(hashint4(id)) % 100 < 60);

-- Герман ездит сам три раза за апрель: казначейство, как и все его люди.
UPDATE trips SET traveler_id = 3195 WHERE traveler_id = 3194;
UPDATE trips SET traveler_id = 3194, department_id = 8, status = 'approved'
WHERE id IN (SELECT DISTINCT ON (part) id FROM (
  SELECT id, ordered_at, CASE WHEN ordered_at >= '2032-04-06' AND ordered_at < '2032-04-08' THEN 1 WHEN ordered_at >= '2032-04-15' AND ordered_at < '2032-04-17' THEN 2
    WHEN ordered_at >= '2032-04-26' AND ordered_at < '2032-04-28' THEN 3 END AS part
  FROM trips WHERE company_id = 1) AS april WHERE part IS NOT NULL ORDER BY part, ordered_at DESC);

CREATE TABLE report_schedules (
  id integer PRIMARY KEY, company_id integer NOT NULL REFERENCES companies (id), kind text NOT NULL CHECK (kind IN ('month', 'week')),
  owner_id integer NOT NULL REFERENCES people (id), send_to text NOT NULL, created_at timestamptz NOT NULL
);
INSERT INTO report_schedules VALUES
  (1, 3, 'month', 3455, 'office@kedr.example', '2032-02-09 11:05:41+03'), (2, 2, 'month', 3412, 'ira@linza.example', '2032-02-17 16:22:03+03'),
  (3, 1, 'month', 3194, 'trips@otrog.example', '2032-03-16 12:47:19+03'), (4, 1, 'week', 3017, 'user3017@otrog.example', '2032-03-17 10:15:52+03'),
  (5, 1, 'week', 3107, 'user3107@otrog.example', '2032-03-19 09:31:27+03'), (6, 1, 'week', 3257, 'user3257@otrog.example', '2032-03-23 17:03:38+03');
