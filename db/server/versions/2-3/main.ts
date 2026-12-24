import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ApartmentsController } from './apartments.ts';
import { BookingsController } from './bookings.ts';
import { PoolController } from './database.ts';
import { OwnersController } from './owners.ts';

@Module({
  controllers: [ApartmentsController, BookingsController, OwnersController, PoolController],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
await app.listen(3000);
console.log('Сервер «Ключа» готов: http://localhost:54300');
