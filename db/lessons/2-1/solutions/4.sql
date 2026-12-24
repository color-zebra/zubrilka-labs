CREATE INDEX bookings_new_idx
  ON bookings (created_at)
WHERE status = 'new';
