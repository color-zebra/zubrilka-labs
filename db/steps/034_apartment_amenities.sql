CREATE TABLE apartment_amenities (
  apartment_id integer NOT NULL REFERENCES apartments (id) ON DELETE CASCADE,
  amenity_id integer NOT NULL REFERENCES amenities (id),
  PRIMARY KEY (apartment_id, amenity_id)
);

INSERT INTO apartment_amenities VALUES
  (1, 1), (1, 2),
  (2, 1), (2, 2), (2, 3),
  (3, 1),
  (4, 1), (4, 2), (4, 3), (4, 4), (4, 5),
  (5, 1), (5, 5),
  (6, 1), (6, 2), (6, 4),
  (7, 1), (7, 2), (7, 3),
  (8, 1),
  (9, 2), (9, 4);
