import type { Trip } from '../dates.ts';
import type { Tx } from '../db/index.ts';

export interface Booking extends Trip {
  id: number;
  tenantId: number;
  flatId: number;
  guestName: string;
  guestEmail: string;
  /** Условия, на которых бронь купили. */
  nightPrice: number;
  weekDiscount: number;
  freeDays: number;
  /** Сколько за неё заплатили. */
  price: number;
  status: 'waiting' | 'confirmed' | 'cancelled';
}

const FIELDS = `
  id, tenant_id AS "tenantId", flat_id AS "flatId",
  guest_name AS "guestName", guest_email AS "guestEmail",
  check_in AS "checkIn", check_out AS "checkOut",
  night_price AS "nightPrice", week_discount AS "weekDiscount",
  free_days AS "freeDays", price, status`;

export class BookingsTable {
  /** tenant — номер заказчика. чужих броней таблица отдавать не должна. */
  constructor(private readonly tx: Tx, private readonly tenant: number) {}

  async find(id: number): Promise<Booking | undefined> {
    const { rows } = await this.tx.query(
      `SELECT ${FIELDS} FROM bookings WHERE id = $1 AND tenant_id = $2`,
      [id, this.tenant],
    );
    return rows[0];
  }

  /** То же, но запирает строку: пока транзакция не кончится, бронь никто не изменит. */
  async lock(id: number): Promise<Booking | undefined> {
    const { rows } = await this.tx.query(
      `SELECT ${FIELDS} FROM bookings
       WHERE id = $1 AND tenant_id = $2 FOR UPDATE`,
      [id, this.tenant],
    );
    return rows[0];
  }

  /** Свободна ли квартира. exceptId — бронь, которую переносят: сама себе она не мешает. */
  async isFree(flatId: number, trip: Trip, exceptId = 0): Promise<boolean> {
    const { rows } = await this.tx.query(
      `SELECT id FROM bookings
       WHERE flat_id = $1
         AND id <> $2
         AND status <> 'cancelled'
         AND check_in < $4
         AND check_out > $3
         AND tenant_id = $5`,
      [flatId, exceptId, trip.checkIn, trip.checkOut, this.tenant],
    );
    return rows.length === 0;
  }

  /** Брони квартиры, которые ещё не начались. */
  async upcoming(flatId: number, today: string): Promise<Booking[]> {
    const { rows } = await this.tx.query(
      `SELECT ${FIELDS} FROM bookings
       WHERE flat_id = $1 AND check_in > $2 AND status <> 'cancelled'
         AND tenant_id = $3
       ORDER BY check_in`,
      [flatId, today, this.tenant],
    );
    return rows;
  }

  async insert(booking: Omit<Booking, 'id' | 'status'>): Promise<number> {
    const { rows } = await this.tx.query(
      `INSERT INTO bookings
         (tenant_id, flat_id, guest_name, guest_email, check_in, check_out,
          night_price, week_discount, free_days, price)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        booking.tenantId, booking.flatId, booking.guestName, booking.guestEmail,
        booking.checkIn, booking.checkOut, booking.nightPrice,
        booking.weekDiscount, booking.freeDays, booking.price,
      ],
    );
    return rows[0].id;
  }

  async trips(ids: number[]): Promise<Map<number, Trip>> {
    const { rows } = await this.tx.query(
      `SELECT id, check_in AS "checkIn", check_out AS "checkOut"
       FROM bookings WHERE id = ANY($1) AND tenant_id = $2`,
      [ids, this.tenant],
    );
    return new Map(rows.map(({ id, ...trip }) => [id, trip]));
  }

  async setTrip(id: number, trip: Trip, price: number) {
    await this.tx.query(
      `UPDATE bookings SET check_in = $2, check_out = $3, price = $4
       WHERE id = $1 AND tenant_id = $5`,
      [id, trip.checkIn, trip.checkOut, price, this.tenant],
    );
  }

  async setCancelled(id: number) {
    await this.tx.query(
      `UPDATE bookings SET status = 'cancelled'
       WHERE id = $1 AND tenant_id = $2`,
      [id, this.tenant],
    );
  }
}
