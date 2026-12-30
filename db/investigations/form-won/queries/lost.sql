-- Прежняя форма: показ записан. Кто попал в отчёт, а кто нет
WITH
  robots AS (
    SELECT browser_id FROM events GROUP BY browser_id, toStartOfMinute(time) HAVING count() >= 5
  ),
  visits AS (
    SELECT browser_id, max(guest_id) AS guest, minIf(time, event = 'form') AS form_at, minIf(time, event = 'booking') AS booked_at,
      countIf(event = 'booking') AS bookings
    FROM events GROUP BY browser_id
  )
SELECT
  b.browser_id > 0 AND v.browser_id NOT IN (SELECT browser_id FROM robots) AS in_report,
  count() AS people,
  round(100 * countIf(bookings > 0) / people) AS booked_percent,
  round(100 * countIf(guest > 0) / people) AS logged_in_percent,
  round(100 * countIf(b.phone_year <= 2024 AND b.browser_id > 0) / people) AS old_phone_percent,
  round(100 * countIf(b.browser_id > 0) / people, 1) AS in_catalog_percent,
  quantileExactIf(0.5)(booked_at - form_at, bookings > 0) AS half_seconds
FROM visits AS v
LEFT JOIN browsers AS b ON b.browser_id = v.browser_id
WHERE v.browser_id IN (SELECT browser_id FROM experiments WHERE variant = 'old')
GROUP BY in_report
ORDER BY in_report DESC;
