-- 14:20. Хотели поднять цену одной квартиры, а WHERE забыли.
UPDATE apartments SET price_per_night = 3200;

-- 14:25. Ошибку ещё никто не заметил, и двое хозяев успели поставить новые цены.
UPDATE apartments SET price_per_night = 5900 WHERE id = 9;
UPDATE apartments SET price_per_night = 2900 WHERE id = 41;
