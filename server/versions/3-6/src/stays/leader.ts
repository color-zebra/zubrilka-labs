import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { Bank } from '../bank/index.ts';
import { transaction } from '../db/index.ts';
import { JobsTable } from '../jobs/jobs.table.ts';
import { Locks } from '../locks/index.ts';
import { NightsTable } from './nights.table.ts';
import { isFinal, type Stay, type StayState, StaysTable } from './stays.table.ts';

/** Ведущий: проводит операцию «поселить гостя» по шагам. Зовёт его исполнитель, задание — «продвинь операцию № 5». */
@Injectable()
export class Leader {
  constructor(
    private readonly bank: Bank,
    private readonly locks: Locks,
  ) {}

  async moveOn(id: number) {
    await this.step(await this.load(id));
  }

  private async step(stay: Stay) {
    const free = await transaction((tx) => new NightsTable(tx).hold(stay));
    if (!free) return this.save(stay, 'cancelled');
    await this.bank.charge(stay.card, stay.price, randomUUID());
    const code = await this.locks.issue(`stay-${stay.id}`);
    await this.save(stay, 'done', code);
  }

  /** Записывает, где мы теперь. */
  private async save(stay: Stay, state: StayState, code: string | null = null) {
    await transaction((tx) => new StaysTable(tx).move(stay, state, code));
  }

  private async load(id: number): Promise<Stay> {
    const stay = await transaction((tx) => new StaysTable(tx).find(id));
    if (!stay) throw new Error(`Операции ${id} нет`);
    return stay;
  }
}
