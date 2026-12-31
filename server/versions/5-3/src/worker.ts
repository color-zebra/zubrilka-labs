import { handleNext } from './payments/index.ts';
import { askWaiting, dropUnpaid } from './rounds/index.ts';
import { doJob, everyRound, loop, stop } from './worker/index.ts';

// Второй вход: тот же код, но другой процесс. Людям он не отвечает, а делает отложенное.
// Кругов четыре, и друг друга они не ждут: молчит почта — оплаты всё равно разбираются.
process.once('SIGTERM', stop);
console.log('Исполнитель готов');
await Promise.all([loop(handleNext), loop(doJob), everyRound(askWaiting), everyRound(dropUnpaid)]);
process.exit();
