import { transaction } from '../db/index.ts';
import { Refusal } from '../errors.ts';
import { JobsTable } from '../jobs/index.ts';
import { PaymentsTable } from '../payments/index.ts';
import { RefundsTable } from './refunds.table.ts';

/** Что поддержка прислала из формы «Вернуть деньги». Номер возврата форма получила, когда открылась. */
export interface RefundForm {
  id: string;
  bookingId: number;
  /** Копейки. */
  amount: number;
  way: 'service' | 'bank';
  reason: string;
}

/** Поддержка нажала «Вернуть». */
export async function askRefund(form: RefundForm) {
  return transaction(async (tx) => {
    const refunds = new RefundsTable(tx);
    const payment = await new PaymentsTable(tx).findPaid(form.bookingId);
    if (!payment) throw new Refusal(404, 'Эту бронь не оплачивали');
    if (form.way === 'bank') return { id: form.id, status: 'done' };

    const returned = (await refunds.findAlive(payment.id)).reduce((sum, { amount }) => sum + amount, 0);
    if (returned + form.amount > payment.amount) throw new Refusal(409, 'Больше, чем заплатили');
    const refund = await refunds.insert({ ...form, id: await refunds.nextId(), payment_id: payment.id });
    await new JobsTable(tx).add('refund', { refundId: refund.id });
    return refund;
  });
}
