import { Injectable } from '@nestjs/common';
import { Bank } from '../bank/index.ts';
import { transaction } from '../db/index.ts';
import { RefundsTable } from './refunds.table.ts';

/** Дело «вернуть залог»: позвать банк и записать, что деньги отданы. Не вышло — ошибка. */
@Injectable()
export class ReturnDeposit {
  constructor(private readonly bank: Bank) {}

  async run(refundId: number) {
    const refund = await transaction((tx) => new RefundsTable(tx).find(refundId));
    if (!refund) throw new Error(`Возврата ${refundId} нет`);
    await this.bank.refund(refund.payment, refund.amount);
    await transaction((tx) => new RefundsTable(tx).setReturned(refund.id));
  }
}
