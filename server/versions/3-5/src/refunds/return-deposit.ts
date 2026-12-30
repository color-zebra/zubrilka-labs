import { Injectable } from '@nestjs/common';
import { Bank } from '../bank/index.ts';
import { transaction } from '../db/index.ts';
import { RefundsTable } from './refunds.table.ts';

/** Дело «вернуть залог»: попросить банк. Дошли ли деньги, банк расскажет сам, событием. Не вышло — ошибка. key — ключ повтора для банка. */
@Injectable()
export class ReturnDeposit {
  constructor(private readonly bank: Bank) {}

  async run(refundId: number, key: string) {
    const refund = await transaction((tx) => new RefundsTable(tx).find(refundId));
    if (!refund) throw new Error(`Возврата ${refundId} нет`);
    const { payment, amount } = refund;
    await this.bank.refund({ payment, amount, refundId }, key);
  }
}
