import { pool } from './database.ts';
import { log } from './log.ts';

let going = false;

/** Одна выплата. Строку запираем, чтобы другая копия не заплатила второй раз. false — платить больше некому. */
async function payNext() {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [payout] } = await client.query(
      `SELECT id, host_id, amount FROM payouts WHERE status = 'new' ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED`,
    );
    if (payout) {
      const began = performance.now();
      const answer = await fetch(`${process.env.NEIGHBORS_URL}/bank`, {
        method: 'POST', body: JSON.stringify({ payoutId: payout.id, amount: payout.amount }), signal: AbortSignal.timeout(2000),
      });
      if (!answer.ok) throw new Error(`bank answered ${answer.status}`);
      await client.query(`UPDATE payouts SET status = 'paid', paid_at = now() WHERE id = $1`, [payout.id]);
      log('INFO', 'payouts', `payout=${payout.id} host=${payout.host_id} paid, bank ${Math.round(performance.now() - began)}ms`);
    }
    await client.query('COMMIT');
    client.release();
    return Boolean(payout);
  } catch (error) {
    client.release(true);
    throw error;
  }
}

/** Разослать выплаты: workers — сколько вести сразу. */
export async function runPayouts(workers: number) {
  going = true;
  log('INFO', 'payouts', 'started');
  await Promise.all(Array.from({ length: workers }, async () => {
    while (going) {
      const more = await payNext().catch((error: Error) => {
        log('WARN', 'payouts', `${error.message}, will retry`);
        return true;
      });
      if (!more) return;
    }
  }));
  log('INFO', 'payouts', going ? 'finished' : 'stopped');
}

export const stopPayouts = () => (going = false);
