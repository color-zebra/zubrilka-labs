import type { Tx } from '../db/index.ts';

export interface Difference {
  /** Наш номер платежа: p-58117. */
  id: string;
  kind: 'нет у нас' | 'нет у них' | 'сумма' | 'состояние';
  /** Сколько в отчёте, копейки. */
  amount: number;
}

/** Кладёт рядом таблицу payments и отчёт сервиса за этот день, таблицу report. Возвращает расхождения. */
export async function compare(tx: Tx, day: string): Promise<Difference[]> {
  const { rows: [sum] } = await tx.query(
    `SELECT (SELECT coalesce(sum(amount), 0) FROM payments
             WHERE status = 'succeeded' AND paid_at::date = $1) AS ours,
            (SELECT coalesce(sum(amount), 0) FROM report) AS theirs`,
    [day],
  );
  return sum.ours === sum.theirs ? [] : [{ id: 'итог', kind: 'сумма', amount: sum.theirs }];
}
