import { Injectable } from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import { Hopeless, TooOften } from '../bank/index.ts';
import { transaction } from '../db/index.ts';
import { Mail } from '../mail/index.ts';
import { ReturnDeposit } from '../refunds/index.ts';
import { Leader } from '../stays/index.ts';
import { IDLE, MAX_TRIES, TAKE_SECONDS } from '../times.ts';
import { type Job, JobsTable } from './jobs.table.ts';
import { pauseAfter } from './retry.ts';

/** Круг исполнителя: взять задание, сделать, отметить. И так, пока не попросят остановиться. */
@Injectable()
export class Runner {
  /** Просьба остановиться: начатое доделаем, нового не возьмём. */
  private stopping = false;

  constructor(
    private readonly returnDeposit: ReturnDeposit,
    private readonly mail: Mail,
    private readonly leader: Leader,
  ) {}

  stop() {
    this.stopping = true;
  }

  async loop() {
    while (!this.stopping) {
      const worked = await this.step().catch((error) => {
        console.warn(`Круг сорвался: ${error.message}`);
        return false;
      });
      if (!worked) await sleep(IDLE);
    }
  }

  /** Одно задание. false — делать нечего. Пока идёт дело, соединение с базой свободно. */
  async step(): Promise<boolean> {
    const job = await transaction((tx) => new JobsTable(tx).next());
    if (!job) return false;
    const timer = setInterval(() => {
      transaction((tx) => new JobsTable(tx).prolong(job))
        .catch((error) => console.warn(`Не продлили: ${error.message}`));
    }, (TAKE_SECONDS * 1000) / 3);
    try {
      await this.work(job).finally(() => clearInterval(timer));
      await transaction((tx) => new JobsTable(tx).markDone(job));
    } catch (error) {
      await this.fail(job, error);
    }
    return true;
  }

  /** Само дело: для каждого вида задания — своё. Ошибка значит «не вышло». */
  private async work(job: Job) {
    switch (job.kind) {
      case 'refund':
        return this.returnDeposit.run(job.payload.refundId);
      case 'mail':
        return this.mail.send(job.payload.to, job.payload.text);
      case 'stay':
        return this.leader.moveOn(job.payload.stayId);
    }
  }

  /** Что делать с заданием, которое не вышло. */
  private async fail(job: Job, error: unknown) {
    await transaction(async (tx) => {
      const jobs = new JobsTable(tx);
      if (error instanceof TooOften) return jobs.postpone(job, error.wait);
      const tries = job.tries + 1;
      if (error instanceof Hopeless || tries >= MAX_TRIES) {
        return jobs.putAside(job, String(error));
      }
      return jobs.countTry(job, String(error), pauseAfter(tries));
    });
  }
}
