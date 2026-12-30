import { forwardRef, Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/index.ts';
import { HostBalance } from './host-balance.ts';

@Module({
  imports: [forwardRef(() => BookingsModule)],
  providers: [HostBalance],
  exports: [HostBalance],
})
export class MoneyModule {}
