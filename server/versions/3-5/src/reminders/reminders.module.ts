import { Module } from '@nestjs/common';
import { MailModule } from '../mail/index.ts';
import { Alarm } from './alarm.ts';
import { Remind } from './remind.ts';

@Module({ imports: [MailModule], providers: [Alarm, Remind] })
export class RemindersModule {}
