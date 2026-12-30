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
      sumIf(b.amount, k.connected) AS money,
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
  ),
  total AS (
    SELECT
      sum(m.money) AS money,
      sum(m.connected
        - n.connected * m.waiting / n.waiting) AS extra
    FROM months AS m
    CROSS JOIN november AS n
    WHERE m.month > '2029-11-01'
  )
SELECT
  round(money / 1e6, 2) AS turnover,
  round(money * 0.1 / 1e6, 2) AS fee,
  round(extra * 425 / 1e6, 2) AS extra_fee,
  round(extra * 340 / 1e6, 2) AS margin,
  round((extra * 340 - 4 * 150000) / 1e6, 2) AS returned
FROM total;
