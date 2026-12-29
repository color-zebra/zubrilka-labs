import { pool } from './database.ts';
import { log } from './log.ts';

let going = false;
const BATCH = 100;

/** Соединение для рассылки. Не досталось — пробуем снова: письма подождут. */
async function connect() {
  for (;;) {
    try {
      return await pool.connect();
    } catch (error) {
      log('WARN', 'mailing', `${(error as Error).message}, will retry`);
    }
  }
}

/** Часть рассылки: отметить гостей и отдать письма почте. Не дошло до конца — отметок не останется, часть уйдёт заново. */
export async function runMailing(first: number, count: number) {
  going = true;
  const client = await connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      'UPDATE guests SET mailed_at = now() WHERE id >= $1 AND id < $2 RETURNING email', [first, first + count],
    );
    for (let sent = 0; sent < rows.length; sent += BATCH) {
      if (!going) throw new Error('stopped');
      const to = rows.slice(sent, sent + BATCH).map(({ email }) => email);
      const answer = await fetch(`${process.env.NEIGHBORS_URL}/batch`, {
        method: 'POST', body: JSON.stringify({ to }), signal: AbortSignal.timeout(2000),
      });
      const { rejected } = await answer.json() as { rejected: string[] };
      log(rejected.length ? 'WARN' : 'INFO', 'mailing', `letters ${sent + to.length}/${rows.length}${rejected.length ? `, rejected: ${rejected.join(', ')}` : ''}`);
    }
    await client.query('COMMIT');
    client.release();
    log('INFO', 'mailing', 'finished');
  } catch (error) {
    client.release(true);
    log('WARN', 'mailing', (error as Error).message);
  }
}

export const stopMailing = () => (going = false);
