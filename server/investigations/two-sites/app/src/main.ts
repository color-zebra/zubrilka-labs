import 'reflect-metadata';
import { randomBytes } from 'node:crypto';
import { createServer } from 'node:http';
import { hostname } from 'node:os';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NextFunction, Request, Response } from 'express';
import { BookingsController } from './bookings/bookings.controller.ts';
import { runWith, type Tenant } from './context.ts';
import { askConnections, findTenants, warm } from './db/db.ts';
import { FlatsController } from './flats/flats.controller.ts';
import { log } from './log.ts';
import { findTrace, remember, type Step } from './trace.ts';

@Module({ controllers: [BookingsController, FlatsController] })
class AppModule {}

const tenants = new Map<string, Tenant>((await findTenants()).map((tenant: Tenant) => [tenant.host, tenant]));

/** Первая остановка: чей запрос. Заказчика узнают по адресу сайта; когда ответ ушёл, в журнал ложится строка. */
function enter(req: Request, res: Response, next: NextFunction) {
  const tenant = tenants.get(req.hostname);
  if (!tenant) return void res.status(404).json({ message: 'Такого сайта нет' });
  const began = performance.now();
  const requestId = randomBytes(3).toString('hex').slice(1);
  const steps: Step[] = [];
  res.setHeader('x-served-by', hostname());
  res.setHeader('x-request-id', requestId);
  runWith({ tenant, requestId, began, steps }, () => {
    res.once('close', () => {
      const status = res.writableFinished ? res.statusCode : 499;
      const line = `${tenant.host} ${req.method} ${req.originalUrl} ${status} ${Math.round(performance.now() - began)}ms`;
      log(status >= 500 ? 'ERROR' : 'INFO', 'http', line);
      remember({ req: requestId, line, steps });
    });
    next();
  });
}

const app = await NestFactory.create(AppModule, { logger: ['error', 'warn'] });
app.use(enter);
await warm();
await app.listen(3000);

// Второй порт — для выкатки и съёмщика: снаружи его нет, в журнал запросов людей он не попадает.
let cpu = process.cpuUsage();
let at = performance.now();
const INSIDE: Record<string, ((about: string) => unknown) | undefined> = {
  '/release': () => ({ copy: hostname(), release: Number(process.env.RELEASE), status: 'ok' }),
  '/metrics': () => {
    const used = process.cpuUsage(cpu);
    const result = { cpu: Math.round((used.user + used.system) / 10 / (performance.now() - at)), rssMb: Math.round(process.memoryUsage().rss / 1e6) };
    [cpu, at] = [process.cpuUsage(), performance.now()];
    return result;
  },
  '/trace': findTrace,
  '/connections': askConnections,
};
createServer(async (req, res) => {
  const [path, about = ''] = req.url!.split('?');
  const answer = INSIDE[path];
  res.writeHead(answer ? 200 : 404).end(JSON.stringify((await answer?.(about)) ?? null));
}).listen(3001);
log('INFO', 'main', `ready, release ${process.env.RELEASE}`);
