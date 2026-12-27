import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AddressesController } from './addresses.ts';
import { BookingsController } from './bookings.ts';
import { CalendarController } from './calendar.ts';
import { DatabaseErrors } from './database.ts';
import { ExportsController } from './exports.ts';
import { FlatsController } from './flats.ts';
import { HealthController, ReadyController } from './health.ts';
import { MovesController } from './moves.ts';
import { OwnersController } from './owners.ts';
import { PhotosController } from './photos.ts';
import { PricesController } from './prices.ts';
import { SearchesController } from './searches.ts';

@Module({
  controllers: [
    AddressesController, BookingsController, CalendarController,
    ExportsController, FlatsController, HealthController,
    MovesController, OwnersController, PhotosController,
    PricesController, ReadyController, SearchesController,
  ],
})
class AppModule {}

const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn'] });
// Календарь занятых дат весит больше ста килобайт, которые NestJS принимает по умолчанию.
app.useBodyParser('json', { limit: '5mb' });
app.useGlobalFilters(new DatabaseErrors());
await app.listen(3000);
console.log('Сервер «Ключа» готов: http://localhost:54400');
