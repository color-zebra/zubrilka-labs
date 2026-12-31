// reminders/remind.ts — файл целиком
import { Injectable } from '@nestjs/common';
import { BookingsTable } from '../checkouts/index.ts';
import { transaction } from '../db/index.ts';
import { JobsTable } from '../jobs/index.ts';

/** Напоминание «завтра выезд». Само писем не шлёт: только ставит задания, у каждого своё имя. */
@Injectable()
export class Remind {
  /** Будильник зовёт этот метод каждые полсекунды, в жизни — каждые десять минут. */
  async run() {
    await transaction(async (tx) => {
      const stays = await new BookingsTable(tx).leavingTomorrow();
      const jobs = new JobsTable(tx);
      for (const { id, guestEmail, checkOut } of stays) {
        await jobs.add(
          'mail',
          { to: guestEmail, text: `Завтра, ${checkOut}, выезд до полудня` },
          `leave-${id}-${checkOut}`,
        );
      }
    });
  }
}

// jobs/jobs.table.ts
/** Записать дело на потом. uniqueKey — имя дела: второго с таким же именем база не запишет. */
async add<K extends Kind>(kind: K, payload: Payloads[K], uniqueKey: string | null = null) {
  await this.tx.query(
    `INSERT INTO jobs (kind, payload, unique_key) VALUES ($1, $2, $3)
     ON CONFLICT (unique_key) DO NOTHING`,
    [kind, payload, uniqueKey],
  );
}
