-- Урок 1-6: посчитанные оценки хранятся в самой квартире.
ALTER TABLE apartments
  ADD COLUMN rating_avg numeric(3, 2),
  ADD COLUMN reviews_count integer
    NOT NULL DEFAULT 0;

UPDATE apartments AS a
SET reviews_count = (
      SELECT count(*)
      FROM reviews AS r
      JOIN bookings AS b ON b.id = r.booking_id
      WHERE b.apartment_id = a.id),
    rating_avg = (
      SELECT avg(r.rating)
      FROM reviews AS r
      JOIN bookings AS b ON b.id = r.booking_id
      WHERE b.apartment_id = a.id);
