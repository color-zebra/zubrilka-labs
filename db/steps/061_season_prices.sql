-- Урок 1-6: сезонные цены.
CREATE TABLE season_prices (
  apartment_id integer NOT NULL
    REFERENCES apartments (id),
  starts_on date NOT NULL,
  ends_on   date NOT NULL,
  price_per_night integer NOT NULL
    CHECK (price_per_night > 0),
  PRIMARY KEY (apartment_id, starts_on),
  CHECK (ends_on >= starts_on)
);

INSERT INTO season_prices
  (apartment_id, starts_on, ends_on,
   price_per_night)
VALUES
  (4, '2026-06-01', '2026-08-31', 15000),
  (4, '2026-12-28', '2027-01-08', 18000),
  (5, '2026-07-01', '2026-08-31', 6900);
