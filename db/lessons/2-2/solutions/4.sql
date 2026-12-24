SELECT a.id, a.title, sum(p.amount) AS income
FROM apartments AS a
JOIN bookings AS b ON b.apartment_id = a.id
JOIN payments AS p ON p.booking_id = b.id
WHERE a.owner_id = 2
  AND b.check_in >= '2029-06-01'
  AND b.check_in < '2029-09-01'
GROUP BY a.id
ORDER BY income DESC, a.id;
