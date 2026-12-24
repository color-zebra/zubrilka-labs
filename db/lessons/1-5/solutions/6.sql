WITH months AS (
  SELECT date_trunc('month', paid_at)::date
           AS month,
         sum(amount) AS income
  FROM payments
  GROUP BY month
)
SELECT month, income,
       sum(income) OVER (ORDER BY month) AS total
FROM months
ORDER BY month;
