-- Двенадцать случайных броней с телефона за 10 июля, которых нет в счётчике,
-- хотя гость согласился на куки и скрипт счётчика загрузился
SELECT
  b.id,
  formatDateTime(b.created_at, '%H:%i:%S', 'Europe/Moscow') AS created,
  y.method,
  formatDateTime(y.paid_at, '%H:%i:%S', 'Europe/Moscow') AS paid,
  if(r.booking_id = 0, '—', formatDateTime(r.opened_at, '%d.%m %H:%i:%S', 'Europe/Moscow')) AS ready_page
FROM bookings AS b
JOIN booking_pages AS p ON p.booking_id = b.id
JOIN payments AS y ON y.booking_id = b.id
LEFT JOIN ready_pages AS r ON r.booking_id = b.id
WHERE toDate(b.created_at, 'Europe/Moscow') = '2030-07-10'
  AND b.device = 'телефон' AND b.status <> 'cancelled' AND b.is_test = 0
  AND p.consent = 1 AND p.counter_loaded = 1
  AND b.id NOT IN (SELECT booking_id FROM counter_bookings)
ORDER BY sipHash64(b.id)
LIMIT 12;
