import { transaction } from '../db/index.ts';
import { mail } from '../mail/index.ts';
import { rubles } from '../money.ts';

/** Письмо гостю: деньги пришли, а отдать за них нечего. */
export async function sendSorry(paymentId: string) {
  const { rows: [about] } = await transaction((tx) => tx.query(
    `SELECT p.amount, b.id, b.status, g.name, g.email
     FROM payments p JOIN bookings b ON b.id = p.booking_id JOIN guests g ON g.id = b.guest_id
     WHERE p.id = $1`,
    [paymentId],
  ));
  const why = about.status === 'confirmed'
    ? 'эта бронь уже оплачена' : 'бронь снята, а на ваши даты уже есть другой гость';
  await mail.send({
    to: about.email,
    subject: `Возвращаем ${rubles(about.amount)}`,
    text: `${about.name}, мы получили ваши деньги, но ${why}. Возвращаем ${rubles(about.amount)} `
      + 'туда, откуда вы платили. Обычно это занимает до пяти рабочих дней.',
  }, `sorry-${paymentId}`);
}
