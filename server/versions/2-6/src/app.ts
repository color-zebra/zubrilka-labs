import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { APP_FILTER, NestFactory } from '@nestjs/core';
import { BookingsModule } from './bookings/index.ts';
import { RuleErrorFilter } from './errors.ts';
import { ExtrasModule } from './extras/index.ts';
import { FlatsModule } from './flats/index.ts';
import { HealthModule } from './health/index.ts';
import { HostsModule } from './hosts/index.ts';
import { JobsModule } from './jobs/index.ts';
import { MoneyModule } from './money/index.ts';
import { PricesModule } from './prices/index.ts';
import { ReportsModule } from './reports/index.ts';
import { SearchModule } from './search/index.ts';
import { TenantsModule } from './tenants/index.ts';

@Module({
  imports: [
    BookingsModule, ExtrasModule, FlatsModule, HealthModule, HostsModule,
    JobsModule, MoneyModule, PricesModule, ReportsModule,
    SearchModule, TenantsModule,
  ],
  // Отказы по правилу превращаются в ответ 409 одинаково и на сервере, и в тестах.
  providers: [{ provide: APP_FILTER, useClass: RuleErrorFilter }],
})
export class AppModule {}

export const createApp = () =>
  NestFactory.create(AppModule, {
    logger: ['error', 'warn'],
    forceCloseConnections: true,
  });
