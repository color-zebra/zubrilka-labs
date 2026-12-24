WITH numbered AS (
  SELECT apartment_id, guest_id, check_in,
         row_number() OVER (
           PARTITION BY apartment_id
           ORDER BY check_in DESC) AS rn
  FROM bookings
  WHERE status <> 'cancelled'
)
SELECT a.title, g.name, n.check_in
FROM numbered AS n
JOIN apartments AS a ON a.id = n.apartment_id
JOIN guests AS g     ON g.id = n.guest_id
WHERE n.rn = 1;
