import type { Tx } from '../db/index.ts';
import type { Stay } from './stays.table.ts';

/** Занятые ночи. Одну ночь в одной квартире двоим не отдать: за этим следит база. */
export class NightsTable {
  constructor(private readonly tx: Tx) {}

  /** Занять ночи за этой операцией. false — их занял кто-то другой. Уже заняты нами — это «да». */
  async hold({ id, flatId, checkIn, checkOut }: Stay): Promise<boolean> {
    // Двое сразу об одной квартире: второй подождёт, пока первый запишет свои ночи.
    await this.tx.query('SELECT 1 FROM flats WHERE id = $1 FOR UPDATE', [flatId]);
    const { rows: taken } = await this.tx.query(
      `SELECT 1 FROM nights
       WHERE flat_id = $1 AND night >= $2::date AND night < $3::date AND stay_id <> $4`,
      [flatId, checkIn, checkOut, id],
    );
    if (taken.length > 0) return false;
    await this.tx.query(
      `INSERT INTO nights (flat_id, night, stay_id)
       SELECT $1, night::date, $4 FROM generate_series($2::date, $3::date - 1, '1 day') AS night
       ON CONFLICT DO NOTHING`,
      [flatId, checkIn, checkOut, id],
    );
    return true;
  }

  /** Отпустить свои ночи. Чужих не трогает. */
  async release({ id }: Stay) {
    await this.tx.query('DELETE FROM nights WHERE stay_id = $1', [id]);
  }
}
