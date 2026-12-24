-- Урок 1-6: таблица агентства разложена по таблицам «Ключа».
UPDATE agency_sheet
SET owner_phone = '+7 900 000-03-01'
WHERE owner_name = 'Павел Рудин';

INSERT INTO cities (name, timezone)
SELECT DISTINCT city, timezone
FROM agency_sheet
ON CONFLICT (name) DO NOTHING;

INSERT INTO owners (name, phone, joined_on)
SELECT DISTINCT owner_name, owner_phone,
       '2026-09-10'::date
FROM agency_sheet;

INSERT INTO guests (name, email)
SELECT DISTINCT guest_name, guest_email
FROM agency_sheet
ON CONFLICT (email) DO NOTHING;

INSERT INTO apartments
  (owner_id, city_id, title, address, rooms,
   area, price_per_night)
SELECT DISTINCT
  o.id, c.id, s.apartment, s.address, s.rooms,
  s.area, s.price_per_night
FROM agency_sheet AS s
JOIN owners AS o ON o.phone = s.owner_phone
JOIN cities AS c ON c.name = s.city;

INSERT INTO bookings
  (apartment_id, guest_id, check_in, check_out,
   price_per_night, status)
SELECT a.id, g.id, s.check_in, s.check_out,
       s.price_per_night, 'confirmed'
FROM agency_sheet AS s
JOIN cities AS c ON c.name = s.city
JOIN apartments AS a
  ON a.city_id = c.id
 AND a.address = s.address
JOIN guests AS g ON g.email = s.guest_email;
