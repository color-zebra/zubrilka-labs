import { Bank, Hopeless } from '../bank/index.ts';

/** Куда повернуть, если на этом шаге ясно отказали: отменить надо то, что уже сделано. */
const IF_REFUSED: Partial<Record<StayState, StayState>> = {
  'dates-held': 'undo-dates',
  paid: 'undo-money',
};

async moveOn(id: number) {
  const stay = await this.load(id);
  try {
    await this.step(stay);
  } catch (error) {
    const back = IF_REFUSED[stay.state];
    // Не отказ, а сбой или тишина: состояние прежнее, шаг повторят.
    if (!(error instanceof Hopeless) || !back) throw error;
    await this.save(stay, back);
  }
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
    case 'paid': {
      const code = await this.locks.issue(`stay-${stay.id}`);
      return this.save(stay, 'done', code);
    }
    case 'undo-money':
      await this.bank.giveBack(`stay-${stay.id}`);
      return this.save(stay, 'undo-dates');
    case 'undo-dates':
      await transaction((tx) => new NightsTable(tx).release(stay));
      return this.save(stay, 'cancelled');
  }
}
