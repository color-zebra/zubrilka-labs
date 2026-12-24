SELECT m.name
FROM amenities AS m
LEFT JOIN apartment_amenities AS x
  ON x.amenity_id = m.id
WHERE x.amenity_id IS NULL;
