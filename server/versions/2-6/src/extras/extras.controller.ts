import {
  BadRequestException, Body, Controller, Headers, Param, ParseIntPipe, Post,
} from '@nestjs/common';
import { OrderExtra, PRICES, type Order } from './order-extra.ts';

@Controller('bookings')
export class ExtrasController {
  constructor(private readonly orderExtra: OrderExtra) {}

  /** Трансфер или уборка к брони: { kind, day }. Сайт и приложение присылают с заказом заголовок Idempotency-Key. */
  @Post(':id/extras')
  order(
    @Param('id', ParseIntPipe) id: number,
    @Body() { kind, day }: Order,
    @Headers('idempotency-key') key: string,
  ) {
    if (!(kind in PRICES) || !/^\d{4}-\d\d-\d\d$/.test(day)) {
      throw new BadRequestException('Проверьте заказ');
    }
    if (!key) throw new BadRequestException('Нужен заголовок Idempotency-Key');
    return this.orderExtra.run(id, { kind, day }, key);
  }
}
