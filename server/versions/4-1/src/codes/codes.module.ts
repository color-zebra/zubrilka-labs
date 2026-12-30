import { Module } from '@nestjs/common';
import { CountersModule } from '../counters/index.ts';
import { SmsModule } from '../sms/index.ts';
import { CodesController } from './codes.controller.ts';
import { SendCode } from './send-code.ts';

@Module({
  imports: [CountersModule, SmsModule],
  controllers: [CodesController],
  providers: [SendCode],
})
export class CodesModule {}
