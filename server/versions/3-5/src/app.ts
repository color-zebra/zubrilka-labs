import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { APP_FILTER, NestFactory } from '@nestjs/core';
import { BankEventsModule } from './bank-events/index.ts';
import { CheckoutsModule } from './checkouts/index.ts';
import { RuleErrorFilter } from './errors.ts';
import { HealthModule } from './health/index.ts';
import { JobsController, JobsModule } from './jobs/index.ts';
import { QueueModule } from './queue/index.ts';
import { RemindersModule } from './reminders/index.ts';

/** Сервер отвечает людям. */
@Module({
  imports: [CheckoutsModule, BankEventsModule, HealthModule],
  controllers: [JobsController],
  // Отказы по правилу превращаются в ответ 409.
  providers: [{ provide: APP_FILTER, useClass: RuleErrorFilter }],
})
export class ServerModule {}

/** Исполнитель делает отложенное. Адресов у него нет, люди о нём не знают. */
@Module({ imports: [JobsModule, QueueModule, RemindersModule] })
export class WorkerModule {}

const logger = ['error' as const, 'warn' as const];
export const createServer = () =>
  NestFactory.create(ServerModule, { logger, forceCloseConnections: true });
export const createWorker = () =>
  NestFactory.createApplicationContext(WorkerModule, { logger });
