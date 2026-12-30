-- Записи о бронях, которые принял счётчик: сколько из них ещё не в отчёте в 10:00 11 июля и за сколько секунд попадали остальные
SELECT
  toDate(at, 'Europe/Moscow') AS day,
  count() AS received,
  countIf(loaded_at >= toDateTime('2030-07-11 10:00:00', 'Europe/Moscow')) AS waiting,
  quantileExactIf(0.5)(loaded_at - at, loaded_at < toDateTime('2030-07-11 10:00:00', 'Europe/Moscow')) AS half,
  quantileExactIf(0.99)(loaded_at - at, loaded_at < toDateTime('2030-07-11 10:00:00', 'Europe/Moscow')) AS almost_all
FROM counter_received
WHERE at >= toDateTime('2030-07-05 00:00:00', 'Europe/Moscow') AND at < toDateTime('2030-07-11 00:00:00', 'Europe/Moscow')
GROUP BY day
ORDER BY day;
