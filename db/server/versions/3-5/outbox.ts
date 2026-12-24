import { setTimeout as sleep } from 'node:timers/promises';
import { clickhouse } from './clickhouse.ts';
import { transaction } from './database.ts';
import { redis } from './redis.ts';

/** Строка таблицы исходящих событий. */
export interface OutboxEvent {
  id: string;
  kind: string;
  payload: Record<string, unknown>;
}

type Send = (events: OutboxEvent[]) => Promise<unknown>;

/** Забирает из таблицы до ста событий и отдаёт их в send. Возвращает, сколько событий ушло. */
async function drain(table: string, send: Send) {
  // Задание 4
  return 0;
}

/** Пачка броней и отмен — одной вставкой. */
async function toClickHouse(events: OutboxEvent[]) {
  await clickhouse.insert({
    table: 'booking_log',
    values: events.map(({ id, kind, payload }) => ({
      event_id: id,
      kind,
      ...payload,
    })),
    format: 'JSONEachRow',
  });
}

/** Квартиры изменились: их карточек в Redis больше быть не должно. */
async function dropCards(events: OutboxEvent[]) {
  // Задание 6
}

/** Обработчик одной таблицы: пусто или не вышло — подождёт секунду и посмотрит снова. */
async function work(table: string, send: Send) {
  let lastProblem = '';
  for (;;) {
    let sent = 0;
    try {
      sent = await drain(table, send);
      lastProblem = '';
    } catch (error) {
      const { message } = error as Error;
      // Одно и то же не повторяем: иначе за минуту в журнале шестьдесят одинаковых строк.
      if (message !== lastProblem) console.warn(`Обработчик ${table}: ${message}`);
      lastProblem = message;
    }
    if (sent === 0) await sleep(1000);
  }
}

export function startWorkers() {
  work('outbox', toClickHouse);
  work('card_outbox', dropCards);
}
