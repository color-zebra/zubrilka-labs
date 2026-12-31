import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { APP_FILTER, NestFactory } from '@nestjs/core';
import { BookingsModule } from './bookings/index.ts';
import { BooksModule } from './books/index.ts';
import { RefusalFilter } from './errors.ts';
import { HealthModule } from './health/index.ts';
import { NewsModule } from './news/index.ts';
import { PagesModule } from './pages/index.ts';
import { PaymentsModule } from './payments/index.ts';
import { PhotosModule } from './photos/index.ts';
import { RefundsModule } from './refunds/index.ts';

@Module({
  imports: [PagesModule, BookingsModule, PaymentsModule, RefundsModule, BooksModule, PhotosModule, NewsModule, HealthModule],
  providers: [{ provide: APP_FILTER, useClass: RefusalFilter }],
})
export class ServerModule {}

export const createServer = () =>
  NestFactory.create(ServerModule, {
    logger: ['error', 'warn'], forceCloseConnections: true,
    // Кроме разобранного тела запроса, сохраняем и нетронутое: request.rawBody.
    rawBody: true,
  });
