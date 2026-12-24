-- Большой набор: прошло три года, 10 сентября 2029. Малый набор остаётся на своих номерах, новое дописывается следом.
-- h(число, соль) — «случайность» 0..999999 из хеша. random() зависел бы от порядка, в котором база выполнит запрос.
SET work_mem = '256MB';
SET maintenance_work_mem = '256MB';

CREATE FUNCTION pg_temp.h(value bigint, salt integer) RETURNS integer LANGUAGE sql IMMUTABLE AS
$$ SELECT ((hashint8extended(value, salt) & 2147483647) % 1000000)::integer $$;

-- Ключи снимаем на время загрузки: построить их один раз в конце намного быстрее, чем обновлять на каждой строке.
ALTER TABLE reviews
  DROP CONSTRAINT reviews_booking_id_fkey, DROP CONSTRAINT reviews_booking_id_key, DROP CONSTRAINT reviews_pkey;
ALTER TABLE payments DROP CONSTRAINT payments_booking_id_fkey, DROP CONSTRAINT payments_pkey;
ALTER TABLE bookings
  DROP CONSTRAINT bookings_apartment_id_fkey, DROP CONSTRAINT bookings_guest_id_fkey, DROP CONSTRAINT bookings_pkey;

INSERT INTO owners (id, name, phone, joined_on)
SELECT
  i,
  (ARRAY['Анна', 'Ольга', 'Мария', 'Ирина', 'Елена', 'Дарья'])[1 + h % 6] || ' '
    || (ARRAY['Белова', 'Крылова', 'Панина', 'Седова', 'Громова', 'Лаптева', 'Зимина'])[1 + h / 6 % 7],
  '+7 900 ' || to_char(i, 'FM000-00-00'),
  date '2026-09-15' + i * 690 / 9000
FROM (SELECT i, pg_temp.h(i, 1) AS h FROM generate_series(6, 9000) AS i) AS s;

-- У каждого двадцатого гостя почта записана с заглавными буквами, у каждого пятого нет телефона.
INSERT INTO guests (id, name, email, phone)
SELECT
  i,
  (ARRAY['Игорь', 'Денис', 'Пётр', 'Марат', 'Олег', 'Антон', 'Кирилл'])[1 + h % 7] || ' '
    || (ARRAY['Лапин', 'Ким', 'Воронов', 'Хасанов', 'Седов', 'Громов', 'Лаптев', 'Зимин', 'Орлов'])[1 + h / 7 % 9],
  CASE WHEN h % 20 = 0 THEN 'Guest' || i || '@Example.com' ELSE 'guest' || i || '@example.com' END,
  CASE WHEN h % 10 < 8 THEN '+7 901 ' || to_char(i, 'FM000-00-00') END
FROM (SELECT i, pg_temp.h(i, 2) AS h FROM generate_series(9, 400000) AS i) AS s;

-- Квартиры 11–57 — у Тимура Галеева: вместе с тремя старыми у него пятьдесят.
INSERT INTO apartments
  (id, owner_id, city_id, title, address, rooms, area, price_per_night, pets_allowed, published_on)
SELECT
  i,
  CASE WHEN i <= 57 THEN 2 ELSE 6 + pg_temp.h(i, 4) % 8995 END,
  CASE WHEN h % 100 < 60 THEN 1 WHEN h % 100 < 90 THEN 2 ELSE 3 END,
  (ARRAY['Студия', 'Двушка', 'Трёшка', 'Лофт', 'Мансарда'])[1 + h / 100 % 5] || ' '
    || (ARRAY['у парка', 'в центре', 'у вокзала', 'у озера', 'на набережной', 'у стадиона'])[1 + h / 500 % 6]
    || ' №' || i,
  (ARRAY['Садовая', 'Речная', 'Лесная', 'Парковая', 'Мира'])[1 + h / 7 % 5] || ', ' || (1 + h / 11 % 150),
  rooms,
  rooms * 22 + h % 15,
  1500 + rooms * 900 + h % 40 * 50,
  CASE h / 13 % 3 WHEN 0 THEN true WHEN 1 THEN false END,
  date '2026-10-01' + i * 700 / 30000
FROM (
  SELECT i, pg_temp.h(i, 3) AS h, 1 + pg_temp.h(i, 5) % 4 AS rooms FROM generate_series(11, 30000) AS i
) AS s;

-- У каждой квартиры свои десятидневные окна, в окне не больше одной брони: пересечений нет.
-- Исключение — copy = 1: та же бронь секундой позже у другого гостя. Номера растут по времени создания.
INSERT INTO bookings (id, apartment_id, guest_id, check_in, check_out, price_per_night, status, created_at)
SELECT
  20 + row_number() OVER (ORDER BY created_at, apartment_id, copy),
  apartment_id,
  9 + pg_temp.h(slot * 2 + copy, 8)::bigint * 1000003 % 399992,
  check_in,
  check_in + nights,
  price_per_night,
  CASE
    WHEN created_at > '2029-09-09 08:00+03' AND h_status % 2 = 0 THEN 'new'
    WHEN h_status % 100 < 8 THEN 'cancelled'
    ELSE 'confirmed'
  END,
  created_at
FROM (
  SELECT
    *,
    pg_temp.h(slot, 9) AS h_status,
    check_in::timestamptz - make_interval(days => 1 + (h % 60) * (h / 60 % 60) / 60, secs => h_time % 86400 - copy)
      AS created_at
  FROM (
    SELECT
      a.id AS apartment_id,
      a.price_per_night,
      a.published_on,
      slot,
      pg_temp.h(slot, 6) AS h,
      pg_temp.h(slot, 7) AS h_time,
      date '2026-10-05' + n * 10 + pg_temp.h(slot, 10) % 5 AS check_in,
      1 + pg_temp.h(slot, 11) % 5 AS nights,
      65 + pg_temp.h(a.id, 12) % 35 AS popularity
    FROM apartments AS a
    CROSS JOIN generate_series(0, 112) AS n
    CROSS JOIN LATERAL (SELECT a.id::bigint * 1000 + n AS slot) AS x
    WHERE a.published_on IS NOT NULL
  ) AS slots
  -- Двойные брони: около одной на пятьдесят тысяч и две — с заездом после сегодняшнего дня.
  CROSS JOIN LATERAL generate_series(0, (h_time % 50000 = 7 OR slot IN (23108, 12019108))::int) AS copy
  WHERE check_in > published_on AND h % 100 < popularity
) AS drafts
WHERE created_at < '2029-09-10 08:00+03';

-- Подтверждённая бронь оплачена сразу, каждая десятая — двумя платежами; за отменённую деньги вернули через день.
INSERT INTO payments (id, booking_id, amount, paid_at)
SELECT 21 + row_number() OVER (ORDER BY paid_at, booking_id, n), booking_id, amount, paid_at
FROM (
  SELECT
    id AS booking_id,
    n,
    CASE
      WHEN n = 3 THEN -total
      WHEN in_two AND n = 1 THEN total / 2
      WHEN in_two THEN total - total / 2
      ELSE total
    END AS amount,
    CASE n
      WHEN 1 THEN created_at + interval '5 minutes'
      WHEN 2 THEN check_in::timestamptz + interval '14 hours'
      ELSE created_at + interval '1 day'
    END AS paid_at
  FROM (
    SELECT
      *,
      (check_out - check_in) * price_per_night AS total,
      status = 'confirmed' AND pg_temp.h(id, 13) % 10 = 0 AS in_two
    FROM bookings
    WHERE id > 20 AND status <> 'new'
  ) AS b
  CROSS JOIN generate_series(1, 3) AS n
  WHERE n = 1 OR (n = 2 AND in_two) OR (n = 3 AND status = 'cancelled')
) AS p
WHERE paid_at < '2029-09-10 08:00+03';

INSERT INTO reviews (id, booking_id, rating, body, created_at)
SELECT
  10 + row_number() OVER (ORDER BY check_out, id),
  id,
  CASE WHEN h % 100 < 55 THEN 5 WHEN h % 100 < 82 THEN 4 WHEN h % 100 < 92 THEN 3 WHEN h % 100 < 96 THEN 2 ELSE 1 END,
  CASE WHEN h / 100 % 3 > 0 THEN (ARRAY['Всё как на фото', 'Чисто и тихо', 'Шумный двор', 'Приедем ещё раз',
    'Не хватило посуды', 'Отличный вид из окна'])[1 + h / 300 % 6] END,
  check_out::timestamptz + make_interval(hours => 10, secs => h % 80000)
FROM (
  SELECT id, check_out, pg_temp.h(id, 14) AS h
  FROM bookings
  WHERE id > 20 AND status = 'confirmed' AND check_out < '2029-09-09'
) AS b
WHERE h % 10 < 4;

INSERT INTO apartment_amenities
SELECT a.id, m
FROM apartments AS a
CROSS JOIN generate_series(1, 5) AS m
WHERE a.id > 10 AND pg_temp.h(a.id * 10 + m, 15) % 100 < (ARRAY[95, 85, 60, 35, 40])[m];

ALTER TABLE bookings ADD PRIMARY KEY (id);
ALTER TABLE bookings
  ADD FOREIGN KEY (apartment_id) REFERENCES apartments (id), ADD FOREIGN KEY (guest_id) REFERENCES guests (id);
ALTER TABLE payments ADD PRIMARY KEY (id), ADD FOREIGN KEY (booking_id) REFERENCES bookings (id);
ALTER TABLE reviews ADD PRIMARY KEY (id), ADD UNIQUE (booking_id), ADD FOREIGN KEY (booking_id) REFERENCES bookings (id);

UPDATE apartments AS a
SET reviews_count = s.reviews, rating_avg = s.rating
FROM (
  SELECT b.apartment_id, count(*) AS reviews, avg(r.rating) AS rating
  FROM reviews AS r
  JOIN bookings AS b ON b.id = r.booking_id
  GROUP BY b.apartment_id
) AS s
WHERE a.id = s.apartment_id;

SELECT
  setval(pg_get_serial_sequence('owners', 'id'), (SELECT max(id) FROM owners)),
  setval(pg_get_serial_sequence('guests', 'id'), (SELECT max(id) FROM guests)),
  setval(pg_get_serial_sequence('apartments', 'id'), (SELECT max(id) FROM apartments)),
  setval(pg_get_serial_sequence('bookings', 'id'), (SELECT max(id) FROM bookings)),
  setval(pg_get_serial_sequence('payments', 'id'), (SELECT max(id) FROM payments)),
  setval(pg_get_serial_sequence('reviews', 'id'), (SELECT max(id) FROM reviews));

RESET work_mem;
RESET maintenance_work_mem;
