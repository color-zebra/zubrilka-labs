import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { APP_FILTER, NestFactory } from '@nestjs/core';
import { CodesModule } from './codes/index.ts';
import { RefusalFilter } from './errors.ts';
import { HealthModule } from './health/index.ts';
import { LoginModule } from './login/index.ts';

@Module({
  imports: [CodesModule, LoginModule, HealthModule],
  providers: [{ provide: APP_FILTER, useClass: RefusalFilter }],
})
export class ServerModule {}

export const createServer = () =>
  NestFactory.create(ServerModule, {
    logger: ['error', 'warn'], forceCloseConnections: true,
  });
