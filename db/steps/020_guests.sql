-- Итог урока 1-2: гости загружены из CSV, пустые телефоны стали NULL, цена первой квартиры поднята.
CREATE TABLE guests (
  id integer,
  name text,
  email text,
  phone text
);

INSERT INTO guests VALUES
  (1, 'Игорь Лапин', 'igor@example.com', '+7 900 000-02-01'),
  (2, 'Мария Соколова', 'maria@example.com', '+7 900 000-02-02'),
  (3, 'Денис Ким', 'denis@example.com', NULL),
  (4, 'Алина Юсупова', 'alina@example.com', '+7 900 000-02-04'),
  (5, 'Пётр Воронов', 'petr@example.com', '+7 900 000-02-05'),
  (6, 'Елена Жукова', 'elena@example.com', NULL),
  (7, 'Марат Хасанов', 'marat@example.com', '+7 900 000-02-07'),
  (8, 'Нина Орлова', 'nina@example.com', '+7 900 000-02-08'),
  (9, 'Денис Ким', 'Denis@Example.com', NULL);

UPDATE apartments SET price_per_night = 3200 WHERE id = 1;
