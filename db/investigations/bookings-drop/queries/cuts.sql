-- Чем пропавшие брони отличаются от увиденных: 10 июля, телефоны, гость согласился на куки, скрипт счётчика загрузился.
-- Из ста увиденных и из ста пропавших — сколько таких
WITH phones AS (
  SELECT
    c.booking_id > 0 AS seen,
    [
      concat('город: ', b.city),
      concat('браузер: ', p.browser),
      if(b.first_time, 'гость: впервые', 'гость: бывал раньше'),
      if(b.amount < 12000, 'сумма: до 12 тысяч', 'сумма: 12 тысяч и больше'),
      if(b.check_in - toDate(b.created_at, 'Europe/Moscow') <= 3, 'заезд: в ближайшие три дня', 'заезд: позже'),
      concat('оплата: ', y.method),
      if(p.utm_source = 'vk', 'пришёл: с рекламы', 'пришёл: сам')
    ] AS traits
  FROM bookings AS b
  JOIN booking_pages AS p ON p.booking_id = b.id
  JOIN payments AS y ON y.booking_id = b.id
  LEFT JOIN counter_bookings AS c ON c.booking_id = b.id
  WHERE b.company_id = 0 AND b.status <> 'cancelled' AND b.is_test = 0
    AND b.device = 'телефон' AND p.consent = 1 AND p.counter_loaded = 1
    AND toDate(b.created_at, 'Europe/Moscow') = '2030-07-10'
)
SELECT
  arrayJoin(traits) AS trait,
  round(100 * countIf(seen) / (SELECT countIf(seen) FROM phones)) AS seen_percent,
  round(100 * countIf(NOT seen) / (SELECT countIf(NOT seen) FROM phones)) AS lost_percent,
  (SELECT countIf(seen) FROM phones) AS all_seen,
  (SELECT countIf(NOT seen) FROM phones) AS all_lost
FROM phones
GROUP BY trait
ORDER BY trait;
