import type { Tx } from '../db/index.ts';

/** Какой сегодня день у «Ключа»: '2032-02-11'. В лаборатории он записан в таблице, чтобы проверка могла его перелистнуть. */
export async function today(tx: Tx): Promise<string> {
  const { rows } = await tx.query('SELECT today FROM calendar');
  return rows[0].today;
}
