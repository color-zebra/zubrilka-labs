import { Injectable } from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import { transaction } from '../db/index.ts';
import { ReturnDeposit } from '../refunds/index.ts';
import { IDLE } from '../times.ts';
import { type Job, JobsTable } from './jobs.table.ts';

/** Круг исполнителя: взять задание, сделать, отметить. И так, пока процесс жив. */
@Injectable()
export class Runner {
  constructor(private readonly returnDeposit: ReturnDeposit) {}

  async loop() {
    for (;;) {
      const worked = await this.step().catch((error) => {
        console.warn(`Круг сорвался: ${error.message}`);
        return false;
      });
      if (!worked) await sleep(IDLE);
    }
  }

  /** Одно задание. false — делать нечего. Транзакция открыта, пока идёт дело: так задание не возьмёт другой. */
  async step(): Promise<boolean> {
    return transaction(async (tx) => {
      const jobs = new JobsTable(tx);
      const job = await jobs.next();
      if (!job) return false;
      try {
        await this.work(job);
        await jobs.markDone(job.id);
      } catch (error) {
        await jobs.countTry(job.id, String(error));
      }
      return true;
    });
  }

  /** Само дело: для каждого вида задания — своё. Ошибка значит «не вышло». */
  private async work(job: Job) {
    switch (job.kind) {
      case 'refund':
        return this.returnDeposit.run(job.payload.refundId);
    }
  }
}
