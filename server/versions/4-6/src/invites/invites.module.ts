import { Module } from '@nestjs/common';
import { CountersModule } from '../counters/index.ts';
import { MailModule } from '../mail/index.ts';
import { InvitesController } from './invites.controller.ts';

@Module({ imports: [CountersModule, MailModule], controllers: [InvitesController] })
export class InvitesModule {}
