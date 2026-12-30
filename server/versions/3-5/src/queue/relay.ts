import { Injectable } from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import { transaction } from '../db/index.ts';
import { JobsTable } from '../jobs/index.ts';
import { IDLE } from '../times.ts';
import { RefundsQueue } from './refunds.queue.ts';

/** Перекладчик: переносит возвраты из таблицы заданий в очередь. Живёт рядом с исполнителем, в том же процессе. */
@Injectable()
export class Relay {
  private stopping = false;

  constructor(private readonly queue: RefundsQueue) {}

  stop() {
    this.stopping = true;
  }

  async loop() {
    while (!this.stopping) {
      const worked = await this.step().catch((error) => {
        console.warn(`Перекладчик споткнулся: ${error.message}`);
        return false;
      });
      if (!worked) await sleep(IDLE);
    }
  }

  /** Одна порция. false — переносить нечего. */
  async step(): Promise<boolean> {
    return false;
  }
}
