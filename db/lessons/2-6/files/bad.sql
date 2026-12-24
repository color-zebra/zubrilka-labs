-- «Плохая» миграция: всё сразу и в одной транзакции. Выполняйте её, когда рядом идёт lab load гости.
\timing on
BEGIN;
ALTER TABLE bookings ADD COLUMN guests_count integer;
UPDATE bookings AS b
SET guests_count = a.rooms
FROM apartments AS a
WHERE a.id = b.apartment_id;
ALTER TABLE bookings ALTER COLUMN guests_count SET NOT NULL;
COMMIT;
