CREATE INDEX bookings_apartment_check_in_idx
  ON bookings (apartment_id, check_in);
