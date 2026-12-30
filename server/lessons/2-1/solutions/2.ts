import { tripPrice } from '../prices/index.ts';

async run({ flatId, guestName, guestEmail, checkIn, checkOut }: NewBooking) {
  const trip = { checkIn, checkOut };
  return transaction(async (tx) => {
    const flat = await new FlatsTable(tx).lock(flatId);
    if (!flat) throw new NotFoundException('Квартиры нет');
    const bookings = new BookingsTable(tx);
    if (!(await bookings.isFree(flatId, trip))) {
      throw new RuleError('dates_taken', 'Эти даты уже заняты');
    }
    const price = tripPrice(trip, flat);
    const id = await bookings.insert({
      ...flat, ...trip, flatId, guestName, guestEmail, price,
    });
    await this.balance.add(tx, {
      bookingId: id, tenantId: flat.tenantId, hostId: flat.hostId,
      amount: price, reason: 'booking',
    });
    await addJob(tx, 'mail', { to: guestEmail, text: `Бронь ${id} подтверждена` });
    return { id, price };
  });
}
