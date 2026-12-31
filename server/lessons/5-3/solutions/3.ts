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

// books/close-day.ts
import { toText } from '../money.ts';

import { onPaid } from '../payments/index.ts';

import { openCase } from '../support/index.ts';

export async function closeDay(day: string) {
  await loadReport(day);
  return transaction(async (tx) => {
    const differences = await compare(tx, day);
    for (const { id, kind, amount } of differences) {
      if (kind === 'состояние') await onPaid(tx, { order: id, amount: toText(amount) });
      else await openCase(tx, id, `Сверка за ${day}: ${kind}`);
    }
    // Записываем и хороший итог: иначе «всё сошлось» не отличить от «никто не смотрел».
    await new ChecksTable(tx).insert(day, differences.length);
    return { day, differences };
  });
}
