WITH
  gone AS (
    SELECT
      company_id,
      max(toDate(created_at, 'Europe/Moscow')) AS last_day
    FROM bookings
    WHERE company_id > 0
    GROUP BY company_id
    HAVING last_day < '2030-03-01'
  ),
  own AS (
    SELECT p.company_id AS company_id, count() AS bookings
    FROM bookings AS b
    JOIN company_people AS p ON p.user_id = b.guest_id
    WHERE b.company_id = 0
      AND b.status <> 'cancelled'
      AND toDate(b.created_at, 'Europe/Moscow')
        >= '2030-03-01'
    GROUP BY p.company_id
  )
SELECT c.name, g.last_day, o.bookings AS own_bookings
FROM gone AS g
JOIN companies AS c ON c.id = g.company_id
LEFT JOIN own AS o ON o.company_id = g.company_id
ORDER BY g.last_day;
