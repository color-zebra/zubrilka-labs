import { createWorker } from './app.ts';
import { Runner } from './jobs/index.ts';

// Второй вход: тот же код, но другой процесс. Сервер можно остановить, а исполнитель продолжит, и наоборот.
const app = await createWorker();
const runner = app.get(Runner);
console.log('Исполнитель готов');
await runner.loop();
// Сюда доходят, только если круг закончился: дел больше не будет, соединения с базой не нужны.
process.exit(0);
