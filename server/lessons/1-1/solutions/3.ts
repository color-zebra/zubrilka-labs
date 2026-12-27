import { pool } from './database.ts';

@Get()
health() {
  const loopMs = Math.round(delay.max / 1e6);
  delay.reset();
  const { heapUsed, rss } = process.memoryUsage();
  return {
    uptime: Math.round(process.uptime()),
    loopMs,
    heapMb: Math.round(heapUsed / 1e6),
    rssMb: Math.round(rss / 1e6),
    dbWaiting: pool.waitingCount,
  };
}
