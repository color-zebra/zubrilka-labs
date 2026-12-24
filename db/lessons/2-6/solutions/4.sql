SET lock_timeout = '3s';

ALTER TABLE bookings
ADD CONSTRAINT bookings_guests_count_set
  NOT NULL guests_count NOT VALID;

ALTER TABLE bookings
VALIDATE CONSTRAINT bookings_guests_count_set;
