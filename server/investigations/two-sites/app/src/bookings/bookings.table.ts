import type { Tx } from '../db/db.ts';

export interface Booking {
  id: number;
  flatId: number;
  city: string;
  guestEmail: string;
  checkIn: string;
  checkOut: string;
  nightPrice: number;
  price: number;
  terms: { freeDays: number; freeUntilHour: number };
  status: string;
}

const FIELDS = `b.id, b.flat_id AS "flatId", f.city, b.guest_email AS "guestEmail", b.check_in AS "checkIn", b.check_out AS "checkOut",
  b.night_price AS "nightPrice", b.price, b.terms, b.status`;

/** Слой доступа: без номера заказчика его не создать. */
export class BookingsTable {
  constructor(private readonly tx: Tx, private readonly tenant: number) {}

  async find(id: number, lock = ''): Promise<Booking | undefined> {
    const { rows } = await this.tx.query(
      `SELECT ${FIELDS} FROM bookings AS b JOIN flats AS f ON f.id = b.flat_id WHERE b.tenant_id = $1 AND b.id = $2 ${lock}`,
      [this.tenant, id],
    );
    return rows[0];
  }

  /** То же, но запирает строку до конца транзакции. */
  lock(id: number) {
    return this.find(id, 'FOR UPDATE OF b');
  }

  async setCancelled(id: number) {
    await this.tx.query("UPDATE bookings SET status = 'cancelled' WHERE tenant_id = $1 AND id = $2", [this.tenant, id]);
  }

  /** Условия новая бронь берёт у заказчика целиком: какие они, коду знать незачем. */
  async insert(flatNumber: number, guest: string, createdAt: Date, checkIn: string, checkOut: string): Promise<number | undefined> {
    const { rows } = await this.tx.query(
      `INSERT INTO bookings (tenant_id, flat_id, guest_name, guest_email, created_at, check_in, check_out, night_price, price, terms)
       SELECT t.id, f.id, $3, $4, $5, $6::date, $7::date, f.night_price, f.night_price * ($7::date - $6::date), t.terms
       FROM flats AS f JOIN tenants AS t ON t.id = f.tenant_id
       WHERE f.tenant_id = $1 AND f.number = $2
       RETURNING id`,
      [this.tenant, flatNumber, guest, `${guest.replace(/\D/g, '')}@example.com`, createdAt, checkIn, checkOut],
    );
    return rows[0]?.id;
  }
}
