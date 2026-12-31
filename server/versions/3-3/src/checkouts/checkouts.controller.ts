import {
  Body, Controller, Get, HttpCode, NotFoundException, Param, ParseIntPipe, Post,
} from '@nestjs/common';
import { transaction } from '../db/index.ts';
import { RefundsTable } from '../refunds/index.ts';
import { BookingsTable } from './bookings.table.ts';
import { Checkout } from './checkout.ts';
import { depositView } from './deposit.ts';
import { Release } from './release.ts';

@Controller('bookings/:id')
export class CheckoutsController {
  constructor(
    private readonly checkout: Checkout,
    private readonly release: Release,
  ) {}

  /** Хозяин нажал «квартиру принял»: { withhold } — сколько удержать, можно не присылать. */
  @Post('checkout')
  @HttpCode(200)
  run(@Param('id', ParseIntPipe) id: number, @Body() body?: { withhold?: number }) {
    return this.checkout.run(id, Number(body?.withhold ?? 0));
  }

  /** Хозяин передумал удерживать: возвращаем остаток. */
  @Post('release')
  @HttpCode(200)
  giveBack(@Param('id', ParseIntPipe) id: number) {
    return this.release.run(id);
  }

  /** Страница гостя: что с моим залогом. */
  @Get('deposit')
  async deposit(@Param('id', ParseIntPipe) id: number) {
    return transaction(async (tx) => {
      const booking = await new BookingsTable(tx).find(id);
      if (!booking) throw new NotFoundException('Такой брони нет');
      return depositView(booking, await new RefundsTable(tx).ofBooking(id));
    });
  }
}
