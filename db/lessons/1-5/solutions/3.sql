WITH paid AS (
  SELECT booking_id, sum(amount) AS paid
  FROM payments
  GROUP BY booking_id
),
debts AS (
  SELECT b.id, b.guest_id,
         (b.check_out - b.check_in)
           * b.price_per_night
           - COALESCE(p.paid, 0) AS debt
  FROM bookings AS b
  LEFT JOIN paid AS p ON p.booking_id = b.id
  WHERE b.status <> 'cancelled'
)
SELECT d.id, g.name, d.debt
FROM debts AS d
JOIN guests AS g ON g.id = d.guest_id
WHERE d.debt > 0;
