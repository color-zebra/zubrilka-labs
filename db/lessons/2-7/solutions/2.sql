DROP INDEX CONCURRENTLY IF EXISTS
  bookings_apartment_check_in_key;

CREATE INDEX CONCURRENTLY
  bookings_apartment_check_in_idx
  ON bookings (apartment_id, check_in);
