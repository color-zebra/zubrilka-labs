import { transaction } from '../db/index.ts';
import { toKopecks } from '../money.ts';
import { paymentService } from '../service/index.ts';

/** Скачивает отчёт сервиса за день в таблицу report. Прошлый отчёт из неё уходит: там всегда один день. */
export async function loadReport(day: string) {
  const { payments } = await paymentService.report(day);
  await transaction(async (tx) => {
    await tx.query('DELETE FROM report');
    for (const { order, amount } of payments) {
      await tx.query('INSERT INTO report (order_id, amount) VALUES ($1, $2)', [order, toKopecks(amount)]);
    }
  });
}
