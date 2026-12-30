import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/index.ts';
import { ExtrasController } from './extras.controller.ts';
import { OrderExtra } from './order-extra.ts';

@Module({
  imports: [BookingsModule],
  controllers: [ExtrasController],
  providers: [OrderExtra],
})
export class ExtrasModule {}
