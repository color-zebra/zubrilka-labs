-- Постоянный гость с номером 4705, бронирует с компьютера: все его события с 1 октября
SELECT formatDateTime(time, '%d.%m %H:%i:%S', 'Europe/Moscow') AS moment, event, details
FROM events
WHERE guest_id = 4705
ORDER BY time;
