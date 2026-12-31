/** Куда повернуть, если вышел срок: отменить надо и то, что могло случиться, а мы об этом не узнали. */
const IF_LATE: Partial<Record<StayState, StayState>> = {
  new: 'undo-dates',
  'dates-held': 'undo-money',
  paid: 'undo-code',
};

async moveOn(id: number) {
  const stay = await this.load(id);
  const turn = IF_LATE[stay.state];
  if (stay.late && turn) return this.save(stay, turn);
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
    case 'paid':
      return this.save(stay, 'done', await this.codeFor(`stay-${stay.id}`));
    case 'undo-code':
      await this.locks.revoke(`stay-${stay.id}`);
      return this.save(stay, 'undo-money');
    case 'undo-money':
      await this.bank.giveBack(`stay-${stay.id}`);
      return this.save(stay, 'undo-dates');
    case 'undo-dates':
      await transaction((tx) => new NightsTable(tx).release(stay));
      return this.save(stay, 'cancelled');
  }
}

// stays/stays.table.ts
/** Сколько операций не кончилось, хотя срок у них вышел. */
async late(): Promise<number> {
  const { rows } = await this.tx.query(
    `SELECT count(*)::integer AS late FROM stays
     WHERE state NOT IN ('done', 'cancelled') AND deadline < now()`,
  );
  return rows[0].late;
}

// health/health.controller.ts
import { StaysTable } from '../stays/index.ts';

/** Сколько операций не кончилось, хотя срок у них вышел. */
@Get('stays')
async stays() {
  return { late: await transaction((tx) => new StaysTable(tx).late()) };
}
