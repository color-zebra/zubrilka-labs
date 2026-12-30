WITH kinds AS (
  SELECT
    id AS company_id,
    multiIf(
      id IN (SELECT company_id FROM bookings), 'в разделе',
      signed_at IS NULL, 'ждут',
      'не начали') AS kind
  FROM companies
)
SELECT
  toStartOfMonth(b.check_in) AS month,
  sumIf(b.nights, k.kind = 'в разделе') AS connected,
  sumIf(b.nights, k.kind = 'ждут') AS waiting,
  sumIf(b.nights, k.kind = 'не начали') AS idle
FROM bookings AS b
JOIN company_people AS p ON p.user_id = b.guest_id
JOIN kinds AS k ON k.company_id = p.company_id
WHERE b.status <> 'cancelled'
  AND b.check_in >= '2029-11-01'
GROUP BY month
ORDER BY month;
