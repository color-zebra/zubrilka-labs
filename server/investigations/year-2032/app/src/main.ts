import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { hostname } from 'node:os';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import type { NextFunction, Request, Response } from 'express';
import { BookingsController } from './bookings.controller.ts';
import { type Context, runWith } from './context.ts';
import { query } from './db/db.ts';
import { log } from './log.ts';
import { LoginController } from './login/login.controller.ts';
import { RolesController } from './rights/roles.controller.ts';
import { ScimController } from './scim/scim.controller.ts';
import { TripsController } from './trips/trips.controller.ts';

@Module({ controllers: [BookingsController, LoginController, RolesController, ScimController, TripsController] })
class AppModule {}

/** Первая остановка: номер запроса. Когда ответ ушёл, в журнал ложится строка. */
function enter(req: Request, res: Response, next: NextFunction) {
  const began = performance.now();
  const context: Context = { requestId: randomBytes(3).toString('hex').slice(1) };
  res.setHeader('x-served-by', hostname());
  runWith(context, () => {
    res.once('close', () => {
      const status = res.writableFinished ? res.statusCode : 499;
      log(status >= 500 ? 'ERROR' : 'INFO', 'http', `${req.method} ${req.originalUrl} ${status} ${Math.round(performance.now() - began)}ms ${context.who ?? '-'}`);
    });
    next();
  });
}

const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn'] });
// Перед сервером двое своих: фильтр и прокси. Адрес гостя — третий справа.
app.set('trust proxy', 2);
app.use(enter);
await query('SELECT 1');
// Прокси держит свободное соединение минуту. Копия закрывает его позже, иначе запрос попадёт в уже закрытое.
app.getHttpServer().keepAliveTimeout = 75_000;
await app.listen(3000);

// Второй порт — для съёмщика: снаружи его нет, в журнал он не пишет.
let cpu = process.cpuUsage();
let at = performance.now();
createServer((_req, res) => {
  const used = process.cpuUsage(cpu);
  const answer = { copy: hostname(), release: Number(process.env.RELEASE), cpu: Math.round((used.user + used.system) / 10 / (performance.now() - at)) };
  [cpu, at] = [process.cpuUsage(), performance.now()];
  res.end(JSON.stringify(answer));
}).listen(3001);
log('INFO', 'main', `ready, release ${process.env.RELEASE}`);
