import { Injectable, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import { withoutTenant } from '../db/index.ts';
import { finishJob, takeJob } from './jobs.table.ts';
import { MailClient } from './mail-client.ts';

/** Фоновая работа: по одному отправляет письма, записанные заданиями. Не ушло — попробует ещё раз. */
@Injectable()
export class Worker implements OnApplicationBootstrap, OnModuleDestroy {
  private stopped = false;

  constructor(private readonly mail: MailClient) {}

  onApplicationBootstrap() {
    void this.loop();
  }

  onModuleDestroy() {
    this.stopped = true;
  }

  private async loop() {
    while (!this.stopped) {
      const worked = await this.step().catch(() => false);
      if (!worked) await sleep(200);
    }
  }

  /** Одно задание. false — делать нечего или не вышло. */
  private step() {
    return withoutTenant(async (tx) => {
      const job = await takeJob(tx);
      if (!job) return false;
      const sent = await this.mail.send(job.payload).then(() => true, (error) => {
        console.warn(`Письмо по заданию ${job.id} не ушло: ${error.message}`);
        return false;
      });
      await finishJob(tx, job.id, sent);
      return sent;
    });
  }
}
