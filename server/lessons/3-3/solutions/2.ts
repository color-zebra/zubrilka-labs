/** Записывает номер события. false — такой номер уже записан. */
async mark(eventId: string): Promise<boolean> {
  const { rowCount } = await this.tx.query(
    'INSERT INTO seen_events (id) VALUES ($1) ON CONFLICT DO NOTHING',
    [eventId],
  );
  return rowCount === 1;
}

// bank-events/accept.ts
import { SeenTable } from './seen.table.ts';

/** Событие банка: статус для гостя и строка о деньгах для бухгалтерии. Каждое — один раз. */
async run(event: BankEvent) {
  const { refundId, type, amount } = event;
  await transaction(async (tx) => {
    const isNew = await new SeenTable(tx).mark(event.id);
    if (!isNew) return;
    await new RefundsTable(tx).setStatus(refundId, STATUS[type]);
    const money = new MoneyTable(tx);
    if (type === 'arrived') await money.add(refundId, -amount);
    if (type === 'bounced') await money.add(refundId, amount);
  });
}
