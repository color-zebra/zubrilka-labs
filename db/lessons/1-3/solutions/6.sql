\i 1-3/other_tables.sql

CREATE TABLE apartment_amenities (
  apartment_id integer NOT NULL
    REFERENCES apartments (id)
    ON DELETE CASCADE,
  amenity_id integer NOT NULL
    REFERENCES amenities (id),
  PRIMARY KEY (apartment_id, amenity_id)
);

\i 1-3/apartment_amenities.sql
