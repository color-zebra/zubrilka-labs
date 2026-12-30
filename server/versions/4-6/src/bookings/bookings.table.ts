import type { Tx } from '../db/index.ts';

export interface Booking {
  id: number;
  flat_id: number;
  /** Кто едет. */
  person_id: number;
  day: string;
  price: number;
  status: 'new' | 'paid' | 'done' | 'cancelled';
  /** Кто пригласил, если пригласили. */
  inviter_id: number | null;
  /** Скидка гостю. */
  gift: number;
  /** Бонус тому, кто пригласил. */
  bonus: number;
  /** Сколько гость заплатил. */
  paid: number;
}

export class BookingsTable {
  constructor(private readonly tx: Tx) {}

  /** Есть ли у человека оплаченная бронь этой квартиры. */
  async paid(flatId: number, personId: number): Promise<boolean> {
    const { rows } = await this.tx.query(
      `SELECT 1 FROM bookings
        WHERE flat_id = $1 AND person_id = $2 AND status IN ('paid', 'done') LIMIT 1`,
      [flatId, personId],
    );
    return rows.length > 0;
  }

  /** Ездил ли человек с нами раньше или собирается. Отменённые не в счёт. */
  async hasAny(personId: number): Promise<boolean> {
    const { rows } = await this.tx.query(
      "SELECT 1 FROM bookings WHERE person_id = $1 AND status <> 'cancelled' LIMIT 1", [personId],
    );
    return rows.length > 0;
  }

  /** Записывает оплаченную бронь. */
  async insert(booking: Omit<Booking, 'id' | 'status'>): Promise<number> {
    const { rows } = await this.tx.query(
      `INSERT INTO bookings (flat_id, person_id, day, price, inviter_id, gift, bonus, paid, status)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'paid') RETURNING id`,
      [booking.flat_id, booking.person_id, booking.day, booking.price,
        booking.inviter_id, booking.gift, booking.bonus, booking.paid],
    );
    return rows[0].id;
  }

  /** Меняет статус оплаченной брони. Второй раз то же самое не выйдет: вернётся undefined. */
  async close(id: number, status: 'done' | 'cancelled'): Promise<Booking | undefined> {
    const { rows } = await this.tx.query(
      "UPDATE bookings SET status = $2 WHERE id = $1 AND status = 'paid' RETURNING *", [id, status],
    );
    return rows[0];
  }

  async find(id: number): Promise<Booking | undefined> {
    const { rows } = await this.tx.query('SELECT * FROM bookings WHERE id = $1', [id]);
    return rows[0];
  }
}
