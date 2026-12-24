WITH busy AS (
  SELECT DISTINCT b.apartment_id, d.day
  FROM generate_series(
         '2026-08-01'::date, '2026-08-31'::date,
         interval '1 day') AS d(day)
  JOIN bookings AS b
    ON d.day >= b.check_in
   AND d.day < b.check_out
  WHERE b.status <> 'cancelled'
)
SELECT a.title, count(b.day) AS nights
FROM apartments AS a
LEFT JOIN busy AS b ON b.apartment_id = a.id
WHERE a.published_on IS NOT NULL
GROUP BY a.id;
