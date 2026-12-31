import type { Tx } from '../db/index.ts';
import { STAY_LIMIT } from '../times.ts';

/** Что уже сделано: new — ничего, dates-held — даты заняты, paid — деньги списаны, done — код выдан. */
type Forward = 'new' | 'dates-held' | 'paid' | 'done';
/** Что отменяем: undo-code — гасим код, undo-money — возвращаем деньги, undo-dates — отпускаем даты. */
type Back = 'undo-code' | 'undo-money' | 'undo-dates' | 'cancelled';
export type StayState = Forward | Back;

/** Дальше ничего не будет: поселили или отменили. */
export const isFinal = (state: StayState) => state === 'done' || state === 'cancelled';

export interface NewStay {
  flatId: number;
  guestName: string;
  guestEmail: string;
  /** Карта, с которой гость платит. */
  card: string;
  checkIn: string;
  checkOut: string;
  price: number;
}

/** Операция «поселить гостя»: одна строка на все три шага. */
export interface Stay extends NewStay {
  id: number;
  state: StayState;
  code: string | null;
  /** Срок всего дела вышел. */
  late: boolean;
}

export class StaysTable {
  constructor(private readonly tx: Tx) {}

  async insert(stay: NewStay): Promise<number> {
    const { flatId, guestName, guestEmail, card, checkIn, checkOut, price } = stay;
    const { rows } = await this.tx.query(
      `INSERT INTO stays (flat_id, guest_name, guest_email, card, check_in, check_out, price, deadline)
       VALUES ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(secs => $8)) RETURNING id`,
      [flatId, guestName, guestEmail, card, checkIn, checkOut, price, STAY_LIMIT],
    );
    return rows[0].id;
  }

  async find(id: number): Promise<Stay | undefined> {
    const { rows } = await this.tx.query(
      `SELECT id, flat_id AS "flatId", guest_name AS "guestName", guest_email AS "guestEmail",
              card, check_in AS "checkIn", check_out AS "checkOut", price, state, code,
              deadline < now() AS late
       FROM stays WHERE id = $1`,
      [id],
    );
    return rows[0];
  }

  /** Записывает новое состояние, если прежнее никто не сменил. false — нас опередили. */
  async move({ id, state: from }: Stay, to: StayState, code: string | null = null): Promise<boolean> {
    const { rowCount } = await this.tx.query(
      `UPDATE stays SET state = $3, code = coalesce($4, code)
       WHERE id = $1 AND state = $2`,
      [id, from, to, code],
    );
    return rowCount === 1;
  }
}
