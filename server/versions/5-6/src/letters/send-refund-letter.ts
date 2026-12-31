import { transaction } from '../db/index.ts';
import { mail } from '../mail/index.ts';
import { rubles } from '../money.ts';

/** Письмо гостю: сервис принял возврат, деньги в пути. */
export async function sendRefundLetter(refundId: string) {
  const { rows: [about] } = await transaction((tx) => tx.query(
    `SELECT r.amount, r.reason, b.id, g.name, g.email
     FROM refunds r JOIN payments p ON p.id = r.payment_id
       JOIN bookings b ON b.id = p.booking_id JOIN guests g ON g.id = b.guest_id
     WHERE r.id = $1`,
    [refundId],
  ));
  await mail.send({
    from: 'bron@mail.klyuch.example',
    to: about.email,
    subject: `Возвращаем ${rubles(about.amount)}`,
    text: `${about.name}, по брони ${about.id} возвращаем ${rubles(about.amount)}: ${about.reason}. `
      + 'Деньги придут туда, откуда вы платили, обычно до пяти рабочих дней.',
  }, `refund-${refundId}`);
}
