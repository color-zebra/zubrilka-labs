import { Module } from '@nestjs/common';
import { AcceptEvent } from './accept.ts';
import { BankEventsController } from './bank-events.controller.ts';

@Module({ controllers: [BankEventsController], providers: [AcceptEvent] })
export class BankEventsModule {}
