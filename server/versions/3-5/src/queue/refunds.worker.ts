import { Injectable } from '@nestjs/common';
import { type Job, UnrecoverableError, Worker } from 'bullmq';
import { Hopeless, TooOften } from '../bank/index.ts';
import { ReturnDeposit } from '../refunds/index.ts';
import { connection } from './connection.ts';
import { type RefundData, RefundsQueue } from './refunds.queue.ts';
import { WORKER } from './settings.ts';

/** Исполнитель очереди возвратов. Брать, продлевать и отмечать умеет пакет, за нами — само дело. */
@Injectable()
export class RefundsWorker {
  private worker?: Worker<RefundData>;

  constructor(
    private readonly returnDeposit: ReturnDeposit,
    private readonly queue: RefundsQueue,
  ) {}

  start() {
    this.worker = new Worker<RefundData>(
      'refunds', (job) => this.process(job), { connection, ...WORKER },
    );
    this.worker.on('error', () => {});
  }

  /** Начатое доделает, нового не возьмёт. */
  async stop() {
    await this.worker?.close();
  }

  /** Само дело. Ошибка значит «не вышло». */
  async process(job: Job<RefundData>) {
    await this.returnDeposit.run(job.data.refundId, `${job.id}-${job.attemptsMade}`);
  }
}
