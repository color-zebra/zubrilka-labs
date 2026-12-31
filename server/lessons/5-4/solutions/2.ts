import { OVER, PaymentsTable } from '../payments/index.ts';

export async function askRefund(form: RefundForm) {
  return transaction(async (tx) => {
    const refunds = new RefundsTable(tx);
    const payment = await new PaymentsTable(tx).findPaid(form.bookingId);
    if (!payment) throw new Refusal(404, 'Эту бронь не оплачивали');
    // Строка платежа одна на всех: кто пришёл вторым, ждёт здесь. Лишнего база не запишет.
    await new PaymentsTable(tx).addRefunded(payment.id, form.amount);
    const refund = await refunds.insert({ ...form, payment_id: payment.id });
    if (form.way === 'service') await new JobsTable(tx).add('refund', { refundId: refund.id });
    return refund;
  }).catch((error) => {
    if (error.code === OVER) throw new Refusal(409, 'Больше, чем заплатили');
    if (error.code === SAME) throw new Refusal(409, 'Этот возврат уже записан');
    throw error;
  });
}

/** Так Postgres говорит, что строка с таким номером уже есть. */
const SAME = '23505';
