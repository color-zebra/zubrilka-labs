-- Урок 2-1: первые индексы.
CREATE INDEX bookings_guest_id_idx ON bookings (guest_id);
CREATE INDEX bookings_apartment_check_in_idx ON bookings (apartment_id, check_in);
CREATE INDEX bookings_new_idx ON bookings (created_at) WHERE status = 'new';
CREATE UNIQUE INDEX guests_lower_email_idx ON guests (lower(email));
-- По выражению база собирает статистику отдельно.
ANALYZE guests;
