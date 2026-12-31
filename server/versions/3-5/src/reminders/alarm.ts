import { Injectable } from '@nestjs/common';
import { setTimeout as sleep } from 'node:timers/promises';
import { REMIND_EVERY } from '../times.ts';
import { Remind } from './remind.ts';

/** Будильник. Звонит в каждой копии программы: о других копиях он не знает. */
@Injectable()
export class Alarm {
  private stopping = false;

  constructor(private readonly remind: Remind) {}

  stop() {
    this.stopping = true;
  }

  async loop() {
    while (!this.stopping) {
      await this.remind.run().catch((error) => console.warn(`Напоминание сорвалось: ${error.message}`));
      await sleep(REMIND_EVERY);
    }
  }
}
