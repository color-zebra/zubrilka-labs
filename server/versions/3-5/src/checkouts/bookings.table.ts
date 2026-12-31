import type { Tx } from '../db/index.ts';

export interface Booking {
  id: number;
  guestName: string;
  guestEmail: string;
  /** Залог, рублей. */
  deposit: number;
  /** Сколько удержали за поломку. */
  withheld: number;
  /** Номер платежа, которым гость внёс залог. */
  payment: string;
  /** Когда хозяин принял квартиру. null — ещё не принял. */
  checkedOutAt: Date | null;
  /** День выезда: '2032-02-12'. */
  checkOut: string;
}

const FIELDS = `
  id, guest_name AS "guestName", guest_email AS "guestEmail", deposit, withheld, payment,
  checked_out_at AS "checkedOutAt", check_out AS "checkOut"`;

export class BookingsTable {
  constructor(private readonly tx: Tx) {}

  async find(id: number): Promise<Booking | undefined> {
    const { rows } = await this.tx.query(
      `SELECT ${FIELDS} FROM bookings WHERE id = $1`,
      [id],
    );
    return rows[0];
  }

  /** То же, но запирает строку: пока транзакция не кончится, бронь никто не изменит. */
  async lock(id: number): Promise<Booking | undefined> {
    const { rows } = await this.tx.query(
      `SELECT ${FIELDS} FROM bookings WHERE id = $1 FOR UPDATE`,
      [id],
    );
    return rows[0];
  }

  /** Кто выезжает завтра. */
  async leavingTomorrow(): Promise<Booking[]> {
    const { rows } = await this.tx.query(
      `SELECT ${FIELDS} FROM bookings
       WHERE check_out = (SELECT today + 1 FROM calendar) ORDER BY id`,
    );
    return rows;
  }

  async setCheckedOut(id: number, withheld: number) {
    await this.tx.query(
      `UPDATE bookings SET checked_out_at = now(), withheld = $2
       WHERE id = $1`,
      [id, withheld],
    );
  }
}
