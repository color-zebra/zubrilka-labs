import { Body, Controller, Get, HttpCode, Param, ParseIntPipe, Post } from '@nestjs/common';
import { sumOfNights } from '../bookings/index.ts';
import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { PaymentsTable } from '../payments/index.ts';
import { askRefund, type RefundForm } from './ask-refund.ts';
import { RefundsTable } from './refunds.table.ts';

/** Сюда ходит только поддержка. Вход сотрудников в этой копии не сделан: о нём практикум «Взломать и починить». */
@Controller()
export class RefundsController {
  /** Поддержка открыла форму: выдаём номер будущего возврата и показываем, что уже вернули. */
  @Get('bookings/:id/refund-form')
  open(@Param('id', ParseIntPipe) bookingId: number) {
    return transaction(async (tx) => {
      const payment = await new PaymentsTable(tx).findPaid(bookingId);
      if (!payment) throw new Refusal(404, 'Эту бронь не оплачивали');
      const refunds = new RefundsTable(tx);
      return { id: await refunds.nextId(), paid: payment.amount, returned: await refunds.findAlive(payment.id) };
    });
  }

  /** Сколько вернуть за эти ночи: /bookings/7/nights/2033-07-05,2033-07-06. */
  @Get('bookings/:id/nights/:days')
  async nights(@Param('id', ParseIntPipe) bookingId: number, @Param('days') days: string) {
    return { amount: await transaction((tx) => sumOfNights(tx, bookingId, days.split(','))) };
  }

  /** Поддержка нажала «Вернуть»: { id, bookingId, amount, way, reason }, amount — копейки. */
  @Post('refunds')
  @HttpCode(200)
  ask(@Body() form: RefundForm) {
    const amount = Number(form.amount);
    if (!form.id || !(Number.isInteger(amount) && amount > 0)) throw new Refusal(400, 'Нужны id и amount, целые копейки');
    if (!['service', 'bank'].includes(form.way)) throw new Refusal(400, 'way: service или bank');
    return askRefund({ ...form, bookingId: Number(form.bookingId), amount, reason: form.reason || 'без причины' });
  }
}
