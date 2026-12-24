INSERT INTO owners (id, name, phone, joined_on)
VALUES
  (1, 'Анна Белова',
   '+7 900 000-01-01', '2026-04-10'),
  (2, 'Тимур Галеев',
   '+7 900 000-01-02', '2026-04-12');

INSERT INTO apartments
  (id, owner_id, city, title, address, rooms,
   area, price_per_night, pets_allowed,
   published_on)
VALUES
  (1, 1, 'Казань', 'Студия у кремля',
   'Садовая, 12', 1, 28, 3000, false,
   '2026-04-15');

\i 1-1/rows.sql
