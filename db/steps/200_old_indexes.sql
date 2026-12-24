-- Урок 2-1: два индекса, которые уже есть в базе. К концу урока оба окажутся лишними.
CREATE INDEX bookings_apartment_id_idx ON bookings (apartment_id);
CREATE INDEX guests_email_idx ON guests (email);
