/** Вернуть гостю деньги. key — ключ повтора: по нему банк узнаёт просьбу, которую уже выполнил. */
async refund(refund: BankRefund, key: string) {
  const answer = await fetch(`${process.env.NEIGHBORS_URL}/bank/refunds`, {
    method: 'POST',
    headers: { 'Idempotency-Key': key },
    body: JSON.stringify(refund),
    signal: AbortSignal.timeout(BANK_LIMIT),
  });
  if (!answer.ok) throw new Error(`Банк ответил ${answer.status}`);
  return answer.json();
}

// refunds/return-deposit.ts
async run(refundId: number) {
  const refund = await transaction((tx) => new RefundsTable(tx).find(refundId));
  if (!refund) throw new Error(`Возврата ${refundId} нет`);
  const { payment, amount } = refund;
  await this.bank.refund({ payment, amount, refundId }, `refund-${refundId}`);
}
