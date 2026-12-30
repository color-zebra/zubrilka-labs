/** Меняет статус, только если событие новее последнего учтённого. */
async setStatus(id: number, status: RefundStatus, version: number) {
  await this.tx.query(
    `UPDATE refunds SET status = $2, version = $3
     WHERE id = $1 AND version < $3`,
    [id, status, version],
  );
}

// bank-events/accept.ts
/** Событие банка: статус для гостя и строка о деньгах для бухгалтерии. Каждое — один раз. */
async run(event: BankEvent) {
  const { refundId, type, amount, version } = event;
  await transaction(async (tx) => {
    const isNew = await new SeenTable(tx).mark(event.id);
    if (!isNew) return;
    await new RefundsTable(tx).setStatus(refundId, STATUS[type], version);
    const money = new MoneyTable(tx);
    if (type === 'arrived') await money.add(refundId, -amount);
    if (type === 'bounced') await money.add(refundId, amount);
  });
}
