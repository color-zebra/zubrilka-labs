/** Один шаг. Что делать, решает состояние в базе, а не строчка, на которой стоит программа. */
private async step(stay: Stay) {
  switch (stay.state) {
    case 'new': {
      const free = await transaction((tx) => new NightsTable(tx).hold(stay));
      return this.save(stay, free ? 'dates-held' : 'cancelled');
    }
    case 'dates-held':
      await this.bank.charge(stay.card, stay.price, `stay-${stay.id}`);
      return this.save(stay, 'paid');
    case 'paid': {
      const code = await this.locks.issue(`stay-${stay.id}`);
      return this.save(stay, 'done', code);
    }
  }
}

/** Где мы теперь и задание на следующий шаг — одной транзакцией. */
private async save(stay: Stay, state: StayState, code: string | null = null) {
  await transaction(async (tx) => {
    const moved = await new StaysTable(tx).move(stay, state, code);
    // Состояние уже другое — нас опередили, и следующий шаг поставил тот, кто опередил.
    if (moved && !isFinal(state)) await new JobsTable(tx).add('stay', { stayId: stay.id });
  });
}
