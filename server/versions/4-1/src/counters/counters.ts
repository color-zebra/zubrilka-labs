import { Inject, Injectable } from '@nestjs/common';
import type { Redis } from 'ioredis';
import { REDIS } from './redis.ts';

/** Счётчики: кто сколько раз приходил за последнее время. */
@Injectable()
export class Counters {
  private readonly counts = new Map<string, number>();

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Ещё один раз. Возвращает, который он по счёту за эти seconds секунд. */
  async hit(key: string, seconds: number): Promise<number> {
    const name = `${key}:${Math.floor(Date.now() / 1000 / seconds)}`;
    const count = (this.counts.get(name) ?? 0) + 1;
    this.counts.set(name, count);
    return count;
  }
}
