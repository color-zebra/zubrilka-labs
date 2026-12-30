WITH
  real AS (
    SELECT id, guest_id, created_at
    FROM bookings
    WHERE company_id = 0
      AND status <> 'cancelled'
      AND is_test = 0
      AND toDate(created_at, 'Europe/Moscow')
        BETWEEN '2030-03-04' AND '2030-03-10'
  ),
  clicked AS (
    SELECT uniqExact(r.id) AS bookings
    FROM real AS r
    JOIN ad_clicks AS a ON a.guest_id = r.guest_id
    WHERE a.at <= r.created_at
      AND a.at >= r.created_at - INTERVAL 30 DAY
  )
SELECT
  countIf(utm_source = 'vk') AS by_label,
  countIf(lower(utm_source) = 'vk') AS by_any_case,
  (SELECT bookings FROM clicked) AS by_cabinet
FROM booking_pages
WHERE booking_id IN (SELECT id FROM real);
