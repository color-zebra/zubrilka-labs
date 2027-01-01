import type { Tx } from '../db/index.ts';

/** Сколько придёт на счёт за день, копейки: оплаты − возвраты − комиссия сервиса, 2,4 % с каждой оплаты. */
export async function payout(tx: Tx, day: string) {
  const { rows: [sum] } = await tx.query(
    `SELECT (SELECT coalesce(sum(amount), 0)::bigint FROM payments
             WHERE status = 'succeeded' AND (paid_at AT TIME ZONE 'Europe/Moscow')::date = $1) AS paid,
            (SELECT coalesce(sum(amount), 0)::bigint FROM refunds
             WHERE status = 'done' AND (done_at AT TIME ZONE 'Europe/Moscow')::date = $1) AS refunded`,
    [day],
  );
  const fee = Math.round(((sum.paid - sum.refunded) * 24) / 1000);
  return { ...sum, fee, payout: sum.paid - sum.refunded - fee };
}
