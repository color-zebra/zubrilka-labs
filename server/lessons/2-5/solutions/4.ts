import { current } from '../context.ts';

export interface Job {
  id: number;
  tenantId: number | null;
  payload: Letter;
}

/** Записывает задание «отправить письмо» и чьё оно. Транзакция не состоится — не будет и задания. */
export async function addJob(tx: Tx, kind: 'mail', payload: Letter) {
  await tx.query(
    'INSERT INTO jobs (tenant_id, kind, payload) VALUES ($1, $2, $3)',
    [current().tenant.id, kind, payload],
  );
}

/** Берёт одно задание и запирает его: вторая копия сервера возьмёт другое. */
export async function takeJob(tx: Tx): Promise<Job | undefined> {
  const { rows } = await tx.query(
    `SELECT id, tenant_id AS "tenantId", payload FROM jobs
     WHERE NOT done
     ORDER BY tries, id
     LIMIT 1
     FOR UPDATE SKIP LOCKED`,
  );
  return rows[0];
}

// jobs/mail-client.ts
import { current } from '../context.ts';

async send(letter: Letter) {
  const { name, mailFrom } = current().tenant;
  const answer = await fetch(`${process.env.NEIGHBORS_URL}/mail`, {
    method: 'POST',
    body: JSON.stringify({ from: `${name} <${mailFrom}>`, ...letter }),
    signal: AbortSignal.timeout(2000),
  });
  if (!answer.ok) throw new Error(`Почта ответила ${answer.status}`);
}

// jobs/worker.ts
import { runWith } from '../context.ts';

import { TenantsTable } from '../tenants/index.ts';

import { finishJob, takeJob, type Job } from './jobs.table.ts';

import { withoutTenant, type Tx } from '../db/index.ts';

/** Одно задание. false — делать нечего или не вышло. */
private step() {
  return withoutTenant(async (tx) => {
    const job = await takeJob(tx);
    if (!job) return false;
    const sent = await this.send(tx, job).then(() => true, (error) => {
      console.warn(`Письмо по заданию ${job.id} не ушло: ${error.message}`);
      return false;
    });
    await finishJob(tx, job.id, sent);
    return sent;
  });
}

/** Открывает заново контекст, в котором задание записали. */
private async send(tx: Tx, job: Job) {
  const tenant = await new TenantsTable(tx).byId(job.tenantId);
  if (!tenant) throw new Error('не сказано, от чьего имени');
  await runWith({ tenant }, () => this.mail.send(job.payload));
}
