import { ClickHouseLogLevel, createClient } from '@clickhouse/client';

/** Соединение с ClickHouse, одно на весь сервер. Не ответил за пять секунд — ошибка. */
export const clickhouse = createClient({
  url: process.env.CLICKHOUSE_URL,
  request_timeout: 5000,
  // Об ошибках пишет наш код, второй раз не нужно.
  log: { level: ClickHouseLogLevel.OFF },
});
