import { JobsTable } from '../jobs/index.ts';

async run(id: number, withhold: number) {
  return transaction(async (tx) => {
    const bookings = new BookingsTable(tx);
    const booking = await bookings.lock(id);
    if (!booking) throw new NotFoundException('Такой брони нет');
    if (booking.checkedOutAt) {
      throw new RuleError('checked_out', 'Квартиру уже приняли');
    }
    if (withhold < 0 || withhold > booking.deposit) {
      throw new BadRequestException('Удержать можно от нуля до всего залога');
    }
    await bookings.setCheckedOut(id, withhold);

    const amount = booking.deposit - withhold;
    if (amount > 0) {
      const refundId = await new RefundsTable(tx).insert(id, amount);
      await new JobsTable(tx).add('refund', { refundId });
    }
    return { id, refund: amount };
  });
}
