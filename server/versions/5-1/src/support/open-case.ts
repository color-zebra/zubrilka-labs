import type { Tx } from '../db/index.ts';

/** Завести дело для поддержки. О том же платеже и по той же причине второго дела не будет. */
export async function openCase(tx: Tx, paymentId: string, reason: string) {
  await tx.query(
    'INSERT INTO cases (payment_id, reason) VALUES ($1, $2) ON CONFLICT DO NOTHING',
    [paymentId, reason],
  );
}
