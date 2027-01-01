import type { Tx } from '../db/index.ts';

/** Записи о сверках: какой день проверили, сколько платежей было в отчёте и сколько расхождений нашли. */
export class ChecksTable {
  constructor(private readonly tx: Tx) {}

  async insert(day: string, differences: number) {
    await this.tx.query(
      'INSERT INTO checks (day, payments, differences) SELECT $1, count(*), $2 FROM report',
      [day, differences],
    );
  }
}
