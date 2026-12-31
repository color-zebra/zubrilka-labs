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

  /** Одно задание. false — делать нечего. */
  async step(): Promise<boolean> {
    return false;
  }

  /** Само дело: для каждого вида задания — своё. Ошибка значит «не вышло». */
  private async work(job: Job) {
    switch (job.kind) {
      case 'refund':
        return this.returnDeposit.run(job.payload.refundId);
    }
  }
}
