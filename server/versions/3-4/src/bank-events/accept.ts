import { Injectable } from '@nestjs/common';
import { transaction } from '../db/index.ts';
import { RefundsTable } from '../refunds/index.ts';
import { MoneyTable } from './money.table.ts';
import { SeenTable } from './seen.table.ts';

/** Что банк рассказывает о возврате. */
export interface BankEvent {
  /** Номер самого события. Прислали то же событие ещё раз — номер прежний. */
  id: string;
  /** Наш номер возврата: мы сами вписали его в просьбу. */
  refundId: number;
  /** Каким по счёту это событие случилось с возвратом: 1, 2, 3. */
  version: number;
  /** accepted — банк принял просьбу, arrived — деньги дошли, bounced — вернулись обратно. */
  type: 'accepted' | 'arrived' | 'bounced';
  amount: number;
}

const STATUS = {
  accepted: 'returning', arrived: 'returned', bounced: 'bounced',
} as const;

@Injectable()
export class AcceptEvent {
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
}
