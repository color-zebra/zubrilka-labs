WITH
  visits AS (
    SELECT DISTINCT
      company_id,
      toStartOfMonth(
        toDate(created_at, 'Europe/Moscow')) AS month
    FROM bookings
    WHERE company_id > 0
  ),
  starts AS (
    SELECT company_id, min(month) AS started
    FROM visits
    GROUP BY company_id
  )
SELECT
  c.heard,
  uniqExact(c.id) AS companies,
  uniqExactIf(c.id,
    v.month = s.started + INTERVAL 1 MONTH) AS returned,
  round(100 * returned / companies) AS percent
FROM starts AS s
JOIN visits AS v ON v.company_id = s.company_id
JOIN companies AS c ON c.id = s.company_id
WHERE s.started < '2030-03-01'
GROUP BY c.heard;
