WITH
  kinds AS (
    SELECT
      id AS company_id,
      id IN (SELECT company_id FROM bookings) AS connected,
      signed_at IS NULL AS waiting
    FROM companies
  ),
  months AS (
    SELECT
      toStartOfMonth(b.check_in) AS month,
      sumIf(b.nights, k.connected) AS connected,
      sumIf(b.nights, k.waiting) AS waiting
    FROM bookings AS b
    JOIN company_people AS p ON p.user_id = b.guest_id
    JOIN kinds AS k ON k.company_id = p.company_id
    WHERE b.status <> 'cancelled'
      AND b.check_in >= '2029-11-01'
    GROUP BY month
  ),
  november AS (
    SELECT connected, waiting
    FROM months
    WHERE month = '2029-11-01'
  )
SELECT
  m.month,
  m.connected AS nights,
  round(n.connected * m.waiting / n.waiting) AS anyway,
  nights - anyway AS extra,
  round((extra * 340 - 150000) / 1000, 1) AS thousands
FROM months AS m
CROSS JOIN november AS n
WHERE m.month > '2029-11-01'
ORDER BY m.month;
