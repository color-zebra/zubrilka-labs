/** Код от двери. Прошлая просьба могла пройти, а ответ — потеряться, поэтому сначала спрашиваем. */
private async codeFor(ref: string): Promise<string> {
  const [known] = await this.locks.find(ref);
  return known ?? this.locks.issue(ref);
}

/** Один шаг, вперёд или назад. Что делать, решает состояние в базе. */
private async step(stay: Stay) {
  switch (stay.state) {
    case 'new': {
      const free = await transaction((tx) => new NightsTable(tx).hold(stay));
      return this.save(stay, free ? 'dates-held' : 'cancelled');
    }
    case 'dates-held':
      await this.bank.charge(stay.card, stay.price, `stay-${stay.id}`);
      return this.save(stay, 'paid');
    case 'paid':
      return this.save(stay, 'done', await this.codeFor(`stay-${stay.id}`));
    case 'undo-money':
      await this.bank.giveBack(`stay-${stay.id}`);
      return this.save(stay, 'undo-dates');
    case 'undo-dates':
      await transaction((tx) => new NightsTable(tx).release(stay));
      return this.save(stay, 'cancelled');
  }
}
