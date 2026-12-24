SELECT format(
  'UPDATE bookings AS b
   SET guests_count = a.rooms
   FROM apartments AS a
   WHERE a.id = b.apartment_id
     AND b.id BETWEEN %s AND %s
     AND b.guests_count IS NULL',
  start, start + 49999)
FROM generate_series(
  1, (SELECT max(id) FROM bookings), 50000)
  AS start
\gexec

VACUUM bookings;
