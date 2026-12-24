INSERT INTO apartments
  (owner_id, city_id, title, address, rooms,
   area, price_per_night)
SELECT DISTINCT
  o.id, c.id, s.apartment, s.address, s.rooms,
  s.area, s.price_per_night
FROM agency_sheet AS s
JOIN owners AS o ON o.phone = s.owner_phone
JOIN cities AS c ON c.name = s.city;
