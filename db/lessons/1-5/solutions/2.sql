SELECT a.title, count(r.id) AS reviews,
       round(avg(r.rating), 1) AS rating
FROM apartments AS a
JOIN bookings AS b ON b.apartment_id = a.id
JOIN reviews AS r  ON r.booking_id = b.id
GROUP BY a.id
HAVING count(r.id) >= 2
ORDER BY rating DESC;
