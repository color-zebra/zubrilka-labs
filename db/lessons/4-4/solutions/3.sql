WITH
  days AS (
    SELECT DISTINCT
      company_id,
      toDate(created_at, 'Europe/Moscow') AS day
    FROM bookings
    WHERE company_id > 0
  ),
  starts AS (
    SELECT company_id, min(day) AS first_day
    FROM days
    GROUP BY company_id
  ),
  facts AS (
    SELECT
      s.first_day AS first_day,
      toStartOfMonth(first_day) AS cohort,
      max(toStartOfMonth(d.day)
        = cohort + INTERVAL 1 MONTH) AS next_month,
      max(toStartOfMonth(d.day) > cohort) AS any_later,
      max(d.day BETWEEN first_day + 30
        AND first_day + 60) AS in_days
    FROM starts AS s
    JOIN days AS d ON d.company_id = s.company_id
    GROUP BY s.company_id, s.first_day
  )
SELECT
  countIf(cohort < '2030-03-01') AS companies,
  countIf(cohort < '2030-03-01' AND next_month) AS rule_1,
  countIf(cohort < '2030-03-01' AND any_later) AS rule_2,
  countIf(first_day + 60 <= '2030-03-31') AS companies_3,
  countIf(first_day + 60 <= '2030-03-31' AND in_days)
    AS rule_3
FROM facts;
