import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { AddressesController } from './addresses.ts';
import { BookingsController } from './bookings.ts';
import { CalendarController } from './calendar.ts';
import { DatabaseErrors, pool, sendError } from './database.ts';
import { ExportsController } from './exports.ts';
import { FlatsController } from './flats.ts';
import { HealthController, ReadyController } from './health.ts';
import { listenInside } from './inside.ts';
import { log } from './log.ts';
import { LoginsController } from './logins.ts';
import { MovesController } from './moves.ts';
import { OwnersController } from './owners.ts';
import { PhotosController } from './photos.ts';
import { PricesController } from './prices.ts';
import { SearchesController } from './searches.ts';
import { current, finishTrace, startTrace } from './trace.ts';
import { markVisit } from './visits.ts';

@Module({
  controllers: [
    AddressesController, BookingsController, CalendarController, ExportsController, FlatsController, HealthController,
    LoginsController, MovesController, OwnersController, PhotosController, PricesController, ReadyController,
    SearchesController,
  ],
})
class AppModule {}

/** Весь запрос — не дольше восьми секунд. */
const LIMIT = 8000;

/** Строка журнала на каждый запрос — когда он закончился, — и его шаги. */
function watch(req: Request, res: Response, next: NextFunction) {
  const store = startTrace(req.method, req.originalUrl);
  const timer = setTimeout(() => sendError(res, new Error('request timeout')), LIMIT);
  res.once('close', () => {
    clearTimeout(timer);
    let error = res.locals.error as string | undefined;
    // Ответ не дошёл до конца: либо вышел срок и оборвали мы, либо человек ушёл сам.
    const status = res.writableFinished || error ? res.statusCode : 499;
    if (error && !res.writableFinished) error += ', response cut off';
    finishTrace(store, status, error);
    const { req: id, method, path, ms } = store.trace;
    log(status >= 500 ? 'ERROR' : error && status < 400 ? 'WARN' : 'INFO', 'http', `req=${id} ${method} ${path} ${status} ${Math.round(ms)}ms${error ? ` ${error}` : ''}`);
  });
  current.run(store, next);
}

const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn'] });
app.use(watch, markVisit);
app.useBodyParser('json', { limit: '5mb' });
app.useGlobalFilters(new DatabaseErrors());
await pool.warm();
await app.listen(3000);
listenInside();
log('INFO', 'main', 'ready');
