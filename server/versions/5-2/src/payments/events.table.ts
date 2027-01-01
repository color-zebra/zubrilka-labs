import type { Tx } from '../db/index.ts';
import type { PaymentEvent } from './event.ts';

/** Сообщения платёжного сервиса, как они пришли. done — исполнитель с сообщением уже разобрался. */
export class EventsTable {
  constructor(private readonly tx: Tx) {}

  /** Записать. То же сообщение второй раз строки не добавит. */
  async insert(event: PaymentEvent) {
    await this.tx.query(
      'INSERT INTO payment_events (id, body) VALUES ($1, $2) ON CONFLICT DO NOTHING',
      [event.id, event],
    );
  }

  /** Самое старое неразобранное. Строка заперта до конца транзакции, запертые другими пропускаем. */
  async next(): Promise<PaymentEvent | undefined> {
    const { rows } = await this.tx.query(
      `SELECT body FROM payment_events WHERE NOT done
       ORDER BY n LIMIT 1 FOR UPDATE SKIP LOCKED`,
    );
    return rows[0]?.body;
  }

  async markDone(id: string) {
    await this.tx.query('UPDATE payment_events SET done = true WHERE id = $1', [id]);
  }
}
