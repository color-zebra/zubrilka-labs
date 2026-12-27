import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { BookingsController } from './bookings.ts';
import { DatabaseErrors } from './database.ts';
import { FlatsController } from './flats.ts';
import { HealthController } from './health.ts';

@Module({
  controllers: [BookingsController, FlatsController, HealthController],
})
class AppModule {}

const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
app.useGlobalFilters(new DatabaseErrors());
await app.listen(3000);
console.log('Сервер «Ключа» готов: http://localhost:54400');
