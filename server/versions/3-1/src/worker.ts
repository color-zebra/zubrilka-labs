import { createWorker } from './app.ts';
import { Runner } from './jobs/index.ts';

// Второй вход: тот же код, но другой процесс. Сервер можно остановить, а исполнитель продолжит, и наоборот.
const app = await createWorker();
console.log('Исполнитель готов');
await app.get(Runner).loop();
