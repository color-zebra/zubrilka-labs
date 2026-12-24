import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ApartmentsController } from './apartments.ts';
import { BookingsController } from './bookings.ts';
import { CitiesController } from './cities.ts';
import { PoolController } from './database.ts';
import { LoginController } from './login.ts';
import { startWorkers } from './outbox.ts';
import { OwnersController } from './owners.ts';
import { SearchController } from './search.ts';

@Module({
  controllers: [
    ApartmentsController, BookingsController, CitiesController,
    LoginController, OwnersController, PoolController, SearchController,
  ],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
await app.listen(3000);
startWorkers();
console.log('Сервер «Ключа» готов: http://localhost:54300');
