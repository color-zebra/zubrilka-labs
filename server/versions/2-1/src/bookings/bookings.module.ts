import { forwardRef, Module } from '@nestjs/common';
import { MoneyModule } from '../money/index.ts';
import { BookingsController } from './bookings.controller.ts';
import { BookingsReader } from './bookings-reader.ts';
import { CancelBooking } from './cancel.ts';
import { CloseFlat } from './close.ts';
import { CreateBooking } from './create.ts';
import { MoveBooking } from './move.ts';

@Module({
  imports: [forwardRef(() => MoneyModule)],
  controllers: [BookingsController],
  providers: [
    BookingsReader, CancelBooking, CloseFlat, CreateBooking, MoveBooking,
  ],
  exports: [BookingsReader],
})
export class BookingsModule {}
