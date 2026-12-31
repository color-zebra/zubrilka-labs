import { createWorker } from './app.ts';
import { Runner } from './jobs/index.ts';
import { RefundsWorker, Relay } from './queue/index.ts';
import { Alarm } from './reminders/index.ts';

// В одном процессе четверо. Runner делает письма из таблицы, Relay переносит возвраты в очередь, RefundsWorker делает их
// из очереди, Alarm напоминает о выезде.
const app = await createWorker();
const refunds = app.get(RefundsWorker);
const loops = [app.get(Runner), app.get(Relay), app.get(Alarm)];
process.on('SIGTERM', () => {
  for (const each of loops) each.stop();
});
refunds.start();
console.log('Исполнитель готов');
await Promise.all(loops.map((each) => each.loop()));
await refunds.stop();
process.exit(0);
