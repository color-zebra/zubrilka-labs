import type { Tx } from '../db/index.ts';

/** Очередь к чужому сервису, одна на все программы: в строке записано, когда можно звонить следующему. */
export class LimitsTable {
  constructor(private readonly tx: Tx) {}

  /**
   * Взять талон. Каждому достаётся своё время, на gap миллисекунд позже предыдущего.
   * Возвращает, сколько миллисекунд ждать до своего.
   */
  async turn(name: string, gap: number): Promise<number> {
    const { rows } = await this.tx.query(
      `UPDATE limits
       SET next_at = greatest(next_at, clock_timestamp()) + make_interval(secs => $2 / 1000.0)
       WHERE name = $1
       RETURNING extract(epoch FROM next_at - clock_timestamp()) * 1000 - $2 AS wait`,
      [name, gap],
    );
    return Math.max(0, Number(rows[0].wait));
  }

  /** Сервис просит подождать: сдвигает всю очередь, для всех программ сразу. */
  async hold(name: string, wait: number) {
    await this.tx.query(
      `UPDATE limits
       SET next_at = greatest(next_at, clock_timestamp() + make_interval(secs => $2 / 1000.0))
       WHERE name = $1`,
      [name, wait],
    );
  }
}
