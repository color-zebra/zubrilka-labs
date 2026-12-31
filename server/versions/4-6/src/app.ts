import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { APP_FILTER, NestFactory } from '@nestjs/core';
import { BookingsModule } from './bookings/index.ts';
import { CalendarsModule } from './calendars/index.ts';
import { CodesModule } from './codes/index.ts';
import { CompanyModule } from './company/index.ts';
import { RefusalFilter } from './errors.ts';
import { FeedsModule } from './feeds/index.ts';
import { FlatsModule } from './flats/index.ts';
import { HealthModule } from './health/index.ts';
import { InvitesModule } from './invites/index.ts';
import { LoginModule } from './login/index.ts';
import { MeModule } from './me/index.ts';
import { MessagesModule } from './messages/index.ts';
import { TripsModule } from './trips/index.ts';

@Module({
  imports: [
    CodesModule, LoginModule, MeModule, FeedsModule, FlatsModule, MessagesModule,
    CalendarsModule, CompanyModule, TripsModule, InvitesModule, BookingsModule,
    HealthModule,
  ],
  providers: [{ provide: APP_FILTER, useClass: RefusalFilter }],
})
export class ServerModule {}

export const createServer = () =>
  NestFactory.create(ServerModule, {
    logger: ['error', 'warn'], forceCloseConnections: true,
  });
