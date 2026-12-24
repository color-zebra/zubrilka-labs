-- Урок 2-5: из каждой пары пересекающихся будущих броней остаётся та, что создана раньше; дальше за этим следит база.
UPDATE bookings AS later
SET status = 'cancelled'
FROM bookings AS earlier
WHERE earlier.apartment_id = later.apartment_id
  AND earlier.id < later.id
  AND earlier.check_in < later.check_out
  AND later.check_in < earlier.check_out
  AND earlier.status <> 'cancelled'
  AND later.status <> 'cancelled'
  AND later.check_out > '2029-09-10'
  AND earlier.check_out > '2029-09-10';

ALTER TABLE bookings ADD CONSTRAINT bookings_no_overlap
  EXCLUDE USING gist (apartment_id WITH =, daterange(check_in, check_out) WITH &&)
  WHERE (status <> 'cancelled' AND check_out > '2029-09-10');
