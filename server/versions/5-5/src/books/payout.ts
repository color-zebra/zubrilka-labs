import type { Tx } from '../db/index.ts';

/** Сколько придёт на счёт за день, копейки. Комиссию округляем с каждой оплаты, как это делает сервис. */
export async function payout(tx: Tx, day: string) {
  const { rows } = await tx.query(
    `SELECT amount FROM payments
     WHERE status = 'succeeded' AND (paid_at AT TIME ZONE 'Europe/Moscow')::date = $1`,
    [day],
  );
  // Перевод со счёта мимо сервиса на его выплату не влияет.
  const { rows: [{ refunded }] } = await tx.query(
    `SELECT coalesce(sum(amount), 0)::bigint AS refunded FROM refunds
     WHERE status = 'done' AND way = 'service' AND (done_at AT TIME ZONE 'Europe/Moscow')::date = $1`,
    [day],
  );
  const paid = rows.reduce((sum, { amount }) => sum + amount, 0);
  const fee = rows.reduce((sum, { amount }) => sum + Math.round((amount * 24) / 1000), 0);
  return { paid, refunded, fee, payout: paid - refunded - fee };
}
