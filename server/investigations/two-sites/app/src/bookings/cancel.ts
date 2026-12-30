import { ConflictException, NotFoundException } from '@nestjs/common';
import { currentTenant } from '../context.ts';
import { transaction } from '../db/db.ts';
import type { Cancel } from '../money/index.ts';
import { BookingsTable } from './bookings.table.ts';
import { decide } from './decide.ts';

/** Отмена: бронь, деньги и письмо — одной транзакцией. */
export function cancelBooking(id: number, from: string, by: Cancel['by'], shown?: number) {
  const tenant = currentTenant();
  return transaction(async (tx) => {
    const bookings = new BookingsTable(tx, tenant);
    const booking = await bookings.lock(id);
    if (!booking) throw new NotFoundException('Такой брони нет');
    if (booking.status !== 'confirmed') throw new ConflictException('Бронь уже отменена');
    const decision = decide(booking, from, by);
    if (decision.kind === 'support') throw new ConflictException('Отменить на сайте уже нельзя');
    // Пока человек читал, правило или день могли смениться. Молча вернуть другую сумму нельзя.
    if (shown !== decision.guest) throw new ConflictException('Условия изменились, посмотрите ещё раз');
    await bookings.setCancelled(id);
    for (const who of ['guest', 'host', 'fee'] as const) {
      if (decision[who]) await tx.query('INSERT INTO money_entries (tenant_id, booking_id, who, amount, reason) VALUES ($1, $2, $3, $4, $5)', [tenant, id, who, decision[who], 'cancel']);
    }
    await tx.query('INSERT INTO jobs (tenant_id, kind, payload) VALUES ($1, $2, $3)', [tenant, 'mail', { to: booking.guestEmail, booking: id, refund: decision.guest }]);
    return { id, refund: decision.guest };
  });
}
