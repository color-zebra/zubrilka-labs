import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS } from './redis.ts';

/** Счётчики: кто сколько раз приходил за последнее время. */
@Injectable()
export class Counters {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Ещё один раз. Возвращает, который он по счёту за эти seconds секунд. */
  async hit(key: string, seconds: number): Promise<number> {
    const name = `${key}:${Math.floor(Date.now() / 1000 / seconds)}`;
    const count = await this.redis.incr(name);
    if (count === 1) await this.redis.expire(name, seconds);
    return count;
  }

  /** Забыть этот счёт: человек доказал, что он свой. */
  async forget(key: string, seconds: number) {
    await this.redis.del(`${key}:${Math.floor(Date.now() / 1000 / seconds)}`);
  }
}
