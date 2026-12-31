import { Injectable } from '@nestjs/common';
import { BookingsTable } from '../checkouts/index.ts';
import { transaction } from '../db/index.ts';
import { Mail } from '../mail/index.ts';
import { today } from './today.ts';

/** Напоминание «завтра выезд». */
@Injectable()
export class Remind {
  /** За какой день уже напомнили. */
  private doneFor = '';

  constructor(private readonly mail: Mail) {}

  /** Будильник зовёт этот метод каждые полсекунды, в жизни — каждые десять минут. */
  async run() {
    const day = await transaction((tx) => today(tx));
    if (this.doneFor === day) return;
    this.doneFor = day;
    const stays = await transaction((tx) => new BookingsTable(tx).leavingTomorrow());
    for (const { guestEmail, checkOut } of stays) {
      await this.mail.send(guestEmail, `Завтра, ${checkOut}, выезд до полудня`);
    }
  }
}
