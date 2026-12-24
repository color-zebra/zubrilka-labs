WITH used AS (
  UPDATE promo_codes
  SET uses_count = uses_count + 1
  WHERE code = 'FIRST100'
    AND uses_count < max_uses
  RETURNING id, percent
)
INSERT INTO promo_uses
  (booking_id, promo_code_id, guest_id, discount)
SELECT b.id, used.id, b.guest_id,
       (b.check_out - b.check_in)
         * b.price_per_night * used.percent / 100
FROM used
JOIN bookings AS b ON b.id = 1784794;
