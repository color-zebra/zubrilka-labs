CREATE MATERIALIZED VIEW owner_income AS
SELECT a.owner_id,
       date_trunc('month', p.paid_at)::date
         AS month,
       sum(p.amount) AS income
FROM payments AS p
JOIN bookings AS b ON b.id = p.booking_id
JOIN apartments AS a ON a.id = b.apartment_id
GROUP BY a.owner_id, month;

CREATE UNIQUE INDEX owner_income_key
  ON owner_income (owner_id, month);
