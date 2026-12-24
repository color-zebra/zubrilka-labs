SELECT o.name,
       COALESCE(sum(p.amount), 0) AS income
FROM owners AS o
LEFT JOIN apartments AS a ON a.owner_id = o.id
LEFT JOIN bookings AS b   ON b.apartment_id = a.id
LEFT JOIN payments AS p   ON p.booking_id = b.id
GROUP BY o.id
ORDER BY income DESC;
