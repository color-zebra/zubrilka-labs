WITH
  kinds AS (
    SELECT
      id AS company_id,
      name = 'Опора' AS opora,
      id IN (SELECT company_id FROM bookings) AS connected,
      signed_at IS NULL AS waiting
    FROM companies
  ),
  months AS (
    SELECT
      toStartOfMonth(b.check_in) AS month,
      sumIf(b.nights, k.connected) AS everyone,
      sumIf(b.nights, k.connected AND NOT k.opora) AS others,
      sumIf(b.nights, k.waiting) AS waiting
    FROM bookings AS b
    JOIN company_people AS p ON p.user_id = b.guest_id
    JOIN kinds AS k ON k.company_id = p.company_id
    WHERE b.status <> 'cancelled'
      AND b.check_in >= '2029-11-01'
    GROUP BY month
  ),
  extra AS (
    SELECT
      m.waiting / n.waiting AS growth,
      m.everyone - n.everyone * growth AS everyone,
      m.others - n.others * growth AS others
    FROM months AS m
    CROSS JOIN months AS n
    WHERE m.month = '2030-03-01'
      AND n.month = '2029-11-01'
  )
SELECT
  round(4226400 / (everyone * 340 - 150000), 1) AS with_opora,
  round(4226400 / (others * 340 - 150000), 1) AS without_opora
FROM extra;
