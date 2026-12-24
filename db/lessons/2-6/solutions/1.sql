SET lock_timeout = '3s';

ALTER TABLE bookings
ADD COLUMN guests_count integer;
