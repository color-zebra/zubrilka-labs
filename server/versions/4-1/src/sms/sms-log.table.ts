import { type Tx } from '../db/index.ts';

/** Журнал трат: кому, на сколько рублей и когда отправили. */
export class SmsLog {
  constructor(private readonly tx: Tx) {}

  async add(phone: string, rubles: number) {
    await this.tx.query(
      'INSERT INTO sms_log (phone, rubles) VALUES ($1, $2)',
      [phone, rubles],
    );
  }
}
