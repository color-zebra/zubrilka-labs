import type { Tx } from '../db/index.ts';

export interface Difference {
  /** Наш номер платежа: p-58117. */
  id: string;
  kind: 'нет у нас' | 'нет у них' | 'сумма' | 'состояние';
  /** Сколько в отчёте, копейки. */
  amount: number;
}

/** Кладёт рядом таблицу payments и отчёт сервиса за этот день, строка к строке. Возвращает расхождения. */
export async function compare(tx: Tx, day: string): Promise<Difference[]> {
  const { rows } = await tx.query(
    `SELECT coalesce(p.id, r.order_id) AS id, r.amount,
            CASE WHEN p.id IS NULL THEN 'нет у нас'
                 WHEN r.order_id IS NULL THEN 'нет у них'
                 WHEN p.amount <> r.amount THEN 'сумма'
                 ELSE 'состояние' END AS kind
     FROM payments p FULL JOIN report r ON r.order_id = p.id
     WHERE p.id IS NULL
        OR (r.order_id IS NULL AND p.status = 'succeeded'
            AND (p.paid_at AT TIME ZONE 'Europe/Moscow')::date = $1)
        OR p.amount <> r.amount
        OR (r.order_id IS NOT NULL AND p.status <> 'succeeded')`,
    [day],
  );
  return rows;
}
