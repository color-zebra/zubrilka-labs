-- Уроки 3-2 и дальше: индекс под список самых дешёвых квартир, его строят в уроке 3-1.
CREATE INDEX apartments_city_price_idx ON apartments (city_id, price_per_night, id) WHERE published_on IS NOT NULL;
