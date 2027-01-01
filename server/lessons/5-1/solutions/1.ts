export async function thanks(tx: Tx, paymentId: string): Promise<State> {
  const payment = await new PaymentsTable(tx).find(paymentId);
  if (!payment) throw new Refusal(404, 'Такого платежа нет');
  const booking = await new BookingsTable(tx).find(payment.booking_id);
  if (payment.status === 'succeeded' && booking?.status !== 'confirmed') return 'orphaned';
  return payment.status;
}

// payments/on-paid.ts
import { BookingsTable } from '../bookings/index.ts';

export async function onPaid(tx: Tx, event: PaymentEvent) {
  const payments = new PaymentsTable(tx);
  const payment = await payments.find(event.order);
  if (!payment) return;
  await payments.markSucceeded(payment.id);
  await new BookingsTable(tx).confirm(payment.booking_id);
}
