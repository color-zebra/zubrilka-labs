import { Module } from '@nestjs/common';
import { Sms } from './sms.ts';

@Module({ providers: [Sms], exports: [Sms] })
export class SmsModule {}
