import { setTimeout as sleep } from 'node:timers/promises';
import { DatabaseErrors, pool } from './database.ts';
import { HealthController, readiness, ReadyController } from './health.ts';
import { liveGuests, PricesController } from './prices.ts';

process.on('SIGTERM', async () => {
  // Не успели за девять секунд — уходим сами, пока не убили.
  setTimeout(() => process.exit(1), 9000).unref();
  readiness.stopping = true;
  await sleep(1000);
  for (const guest of liveGuests) guest.end();
  await app.close();
  await pool.end();
  process.exit(0);
});
