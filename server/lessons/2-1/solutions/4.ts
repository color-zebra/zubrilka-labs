/** Чек по брони. */
export async function receipt(id: number) {
  return transaction(async (tx) => {
    const booking = await new BookingsTable(tx).find(id);
    if (!booking) throw new NotFoundException('Такой брони нет');
    const flat = (await new FlatsTable(tx).find(booking.flatId))!;
    const nights = nightsOf(booking).length;
    return { id, title: flat.title, nights, total: booking.price };
  });
}
