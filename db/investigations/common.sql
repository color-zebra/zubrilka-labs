-- Общее для всех дел. «Случайность» — хеш от номера строки и номера вопроса: у всех и при каждом запуске одинаковая.
-- roll(строка, вопрос) — число от 0 до 1: «отказался ли от куки» и «какой у него телефон» не должны зависеть друг от друга.
CREATE OR REPLACE FUNCTION roll AS (seed, question) -> sipHash64(seed, question) % 1000000 / 1000000;

-- Выбрать номер по весам: [3, 1] — первый втрое чаще второго.
CREATE OR REPLACE FUNCTION choose AS (weights, r) -> arrayFirstIndex(x -> x > r * arraySum(weights), arrayCumSum(weights));

-- Час, когда люди бронируют: ночью почти никого, пик после работы. Дальше — случайные минута и секунда.
CREATE OR REPLACE FUNCTION moment AS (day, seed) -> toDateTime(day, 'Europe/Moscow')
  + 3600 * (choose([14, 8, 5, 3, 3, 5, 10, 20, 34, 46, 54, 58, 60, 58, 55, 54, 56, 61, 70, 80, 88, 86, 66, 36], roll(seed, 901)) - 1)
  + toUInt32(roll(seed, 902) * 3600);

-- Во сколько раз день недели люднее среднего: в выходные бронируют чуть меньше.
CREATE OR REPLACE FUNCTION weekday AS day -> [1.03, 1.02, 1.01, 1.01, 1.02, 0.95, 0.96][toDayOfWeek(day)];
