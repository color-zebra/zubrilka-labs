import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/index.ts';
import { MoneyModule } from '../money/index.ts';
import { HostsController } from './hosts.controller.ts';

@Module({
  imports: [BookingsModule, MoneyModule],
  controllers: [HostsController],
})
export class HostsModule {}
