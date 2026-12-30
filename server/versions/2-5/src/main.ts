import { createApp } from './app.ts';
import { protect } from './db/index.ts';

await protect();
const app = await createApp();
await app.listen(3000);
console.log('Сервер готов: http://klyuch.localhost:54400 и http://gavan.localhost:54400');
