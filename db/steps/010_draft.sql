-- Черновые таблицы: столбцы и типы есть, ключей и правил ещё нет.
CREATE TABLE owners (
  id integer,
  name text,
  phone text,
  joined_on date
);

CREATE TABLE apartments (
  id integer,
  owner_id integer,
  city text,
  title text,
  address text,
  rooms integer,
  area numeric(5, 1),
  price_per_night integer,
  pets_allowed boolean,
  published_on date
);
