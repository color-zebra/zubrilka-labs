/** Задание 2. Модули не ходят друг к другу по кругу. */
export const circles = {
  name: 'без кругов',
  severity: 'error',
  from: {},
  to: { circular: true },
};

// money/host-balance.ts — файл целиком
import { Injectable } from '@nestjs/common';
import { transaction, type Tx } from '../db/index.ts';
import { MoneyTable, type Entry } from './money.table.ts';

/** Счета хозяев: девять десятых от того, что платит гость. */
@Injectable()
export class HostBalance {
  async add(tx: Tx, entry: Entry) {
    const money = new MoneyTable(tx);
    await money.insert(entry, 'guest', entry.amount);
    await money.insert(entry, 'host', Math.round(entry.amount * 0.9));
  }

  /** Сколько начислено хозяину по каждой брони. */
  async byBooking(hostId: number) {
    return transaction((tx) => new MoneyTable(tx).byHost(hostId));
  }
}

// money/money.module.ts — файл целиком
import { Module } from '@nestjs/common';
import { HostBalance } from './host-balance.ts';

@Module({ providers: [HostBalance], exports: [HostBalance] })
export class MoneyModule {}

// bookings/bookings.module.ts — файл целиком
import { Module } from '@nestjs/common';
import { MoneyModule } from '../money/index.ts';
import { BookingsController } from './bookings.controller.ts';
import { BookingsReader } from './bookings-reader.ts';
import { CancelBooking } from './cancel.ts';
import { CloseFlat } from './close.ts';
import { CreateBooking } from './create.ts';
import { MoveBooking } from './move.ts';

@Module({
  imports: [MoneyModule],
  controllers: [BookingsController],
  providers: [
    BookingsReader, CancelBooking, CloseFlat, CreateBooking, MoveBooking,
  ],
  exports: [BookingsReader],
})
export class BookingsModule {}

// hosts/hosts.module.ts — файл целиком
import { Module } from '@nestjs/common';
import { BookingsModule } from '../bookings/index.ts';
import { MoneyModule } from '../money/index.ts';
import { HostsController } from './hosts.controller.ts';

@Module({
  imports: [BookingsModule, MoneyModule],
  controllers: [HostsController],
})
export class HostsModule {}

// hosts/hosts.controller.ts — файл целиком
import { Controller, Get, Param, ParseIntPipe } from '@nestjs/common';
import { BookingsReader } from '../bookings/index.ts';
import { HostBalance } from '../money/index.ts';

@Controller('hosts')
export class HostsController {
  constructor(
    private readonly balance: HostBalance,
    private readonly bookings: BookingsReader,
  ) {}

  /** Выписка хозяина: суммы знают деньги, даты — брони. */
  @Get(':id/statement')
  async statement(@Param('id', ParseIntPipe) id: number) {
    const lines = await this.balance.byBooking(id);
    const trips = await this.bookings.trips(lines.map((line) => line.bookingId));
    return lines.map((line) => ({ ...line, ...trips.get(line.bookingId) }));
  }
}
