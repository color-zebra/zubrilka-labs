import { createApp } from './app.ts';

const app = await createApp();
await app.listen(3000);
console.log('Сервер «Ключа» готов: http://localhost:54400');
