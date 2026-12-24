CREATE UNIQUE INDEX CONCURRENTLY bookings_apartment_check_in_key ON bookings (apartment_id, check_in);
