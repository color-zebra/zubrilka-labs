import { alone, type Tx } from '../db/index.ts';
import { RUBLES_PER_DAY } from '../limits.ts';

/** Журнал трат: кому, на сколько рублей и когда отправили. */
export class SmsLog {
  constructor(private readonly tx: Tx) {}

  async add(phone: string, rubles: number) {
    await this.tx.query(
      'INSERT INTO sms_log (phone, rubles) VALUES ($1, $2)',
      [phone, rubles],
    );
  }

  /** Записывает трату, если за последние 24 часа на неё ещё есть деньги. */
  async spend(phone: string, rubles: number): Promise<boolean> {
    await alone(this.tx, 'sms');
    const { rows } = await this.tx.query(
      `SELECT coalesce(sum(rubles), 0)::integer AS spent FROM sms_log
       WHERE sent_at > now() - interval '24 hours'`,
    );
    if (rows[0].spent + rubles > RUBLES_PER_DAY) return false;
    await this.add(phone, rubles);
    return true;
  }
}
