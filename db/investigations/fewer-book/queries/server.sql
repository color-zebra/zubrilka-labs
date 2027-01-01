-- Тот же гость, 17 октября: что его браузер просил у сервера
SELECT formatDateTime(time, '%H:%i:%S', 'Europe/Moscow') AS moment, method, path, sec_purpose, status
FROM requests
WHERE browser_id = 7014115 AND toDate(time, 'Europe/Moscow') = '2030-10-17'
ORDER BY time;
