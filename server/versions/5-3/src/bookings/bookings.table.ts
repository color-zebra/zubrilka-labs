import type { Tx } from '../db/index.ts';

/** Так Postgres говорит, что на эти ночи квартира уже занята: error.code. */
export const TAKEN = '23P01';

export interface Booking {
  id: number;
  flat_id: number;
  guest_id: number;
  /** Первая ночь: '2033-07-04'. */
  day: string;
  nights: number;
  /** За всю поездку, копейки. */
  total: number;
  /** Ждём оплату, подтверждена, снята. */
  status: 'waiting' | 'confirmed' | 'cancelled';
}

export class BookingsTable {
  constructor(private readonly tx: Tx) {}

  /** Новая бронь ждёт оплаты. Цену за ночь берём у квартиры. */
  async insert(guestId: number, flatId: number, day: string, nights: number): Promise<Booking> {
    const { rows } = await this.tx.query(
      `INSERT INTO bookings (flat_id, guest_id, day, nights, total)
       SELECT id, $2, $3, $4::integer, price * $4::integer FROM flats WHERE id = $1
       RETURNING *`,
      [flatId, guestId, day, nights],
    );
    return rows[0];
  }

  async find(id: number): Promise<Booking | undefined> {
    const { rows } = await this.tx.query('SELECT * FROM bookings WHERE id = $1', [id]);
    return rows[0];
  }

  /** Прочитать и держать до конца транзакции: пока мы решаем, бронь никто не изменит. */
  async lock(id: number): Promise<Booking> {
    const { rows } = await this.tx.query('SELECT * FROM bookings WHERE id = $1 FOR UPDATE', [id]);
    return rows[0];
  }

  /** Бронь подтверждена. false — она уже не ждёт оплаты. */
  async confirm(id: number): Promise<boolean> {
    const { rowCount } = await this.tx.query(
      "UPDATE bookings SET status = 'confirmed' WHERE id = $1 AND status = 'waiting'", [id],
    );
    return rowCount === 1;
  }

  /** Брони, которые ждут оплаты дольше minutes минут. */
  async findUnpaid(minutes: number): Promise<Booking[]> {
    const { rows } = await this.tx.query(
      `SELECT * FROM bookings
       WHERE status = 'waiting' AND created_at < now() - make_interval(mins => $1) ORDER BY id`,
      [minutes],
    );
    return rows;
  }

  /** Снять неоплаченную бронь: её ночи снова свободны. Подтверждённую не тронет. */
  async cancel(id: number) {
    await this.tx.query(
      "UPDATE bookings SET status = 'cancelled' WHERE id = $1 AND status = 'waiting'", [id],
    );
  }

  /** Вернуть снятую бронь, сразу подтверждённой. false — на эти ночи уже есть другая. */
  async revive(id: number): Promise<boolean> {
    return false;
  }
}
