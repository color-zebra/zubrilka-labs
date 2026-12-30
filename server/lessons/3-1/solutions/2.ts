async step(): Promise<boolean> {
  const job = await transaction((tx) => new JobsTable(tx).next());
  if (!job) return false;
  try {
    await this.work(job);
    await transaction((tx) => new JobsTable(tx).markDone(job.id));
  } catch (error) {
    await transaction((tx) => new JobsTable(tx).countTry(job.id, String(error)));
  }
  return true;
}

// bank/bank.ts
async refund(payment: string, amount: number) {
  const answer = await fetch(`${process.env.NEIGHBORS_URL}/bank/refunds`, {
    method: 'POST',
    body: JSON.stringify({ payment, amount }),
    signal: AbortSignal.timeout(BANK_LIMIT),
  });
  if (!answer.ok) throw new Error(`Банк ответил ${answer.status}`);
  return answer.json();
}
