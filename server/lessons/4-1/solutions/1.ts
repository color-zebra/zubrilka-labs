import { tooMany } from '../errors.ts';
import { CODES_PER_PHONE, HOUR } from '../limits.ts';

async run(input: string, address: string) {
  const phone = toPhone(input);
  const byPhone = await this.counters.hit(`code:phone:${phone}`, HOUR);
  if (byPhone > CODES_PER_PHONE) throw tooMany(HOUR);

  const code = newCode();
  await transaction(async (tx) => {
    await new CodesTable(tx).insert(phone, code);
    await new SmsLog(tx).add(phone, priceOf(phone));
  });
  await this.sms.send(phone, `Ключ: ${code} — код, чтобы ВОЙТИ. Никому его не говорите.`);
}

// counters/counters.ts
/** Ещё один раз. Возвращает, который он по счёту за эти seconds секунд. */
async hit(key: string, seconds: number): Promise<number> {
  const name = `${key}:${Math.floor(Date.now() / 1000 / seconds)}`;
  const count = await this.redis.incr(name);
  if (count === 1) await this.redis.expire(name, seconds);
  return count;
}
